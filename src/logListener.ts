import * as vscode from 'vscode';
import { LogEntry, parseLogEntry, RawLogMessage } from './logEntry';
import { LogLevel } from './logLevel';

const LOG_TAG = '📋VSCODE_LOG📋';

export class LogListener implements vscode.Disposable {
    private logs: LogEntry[] = [];
    private apps: Map<string, { platform: string; lastSeen: Date }> = new Map();
    private maxLogs: number;
    private disposables: vscode.Disposable[] = [];
    private isListening = false;

    private _onLogReceived = new vscode.EventEmitter<LogEntry>();
    readonly onLogReceived = this._onLogReceived.event;

    private _onLogsCleared = new vscode.EventEmitter<void>();
    readonly onLogsCleared = this._onLogsCleared.event;

    private _onAppConnected = new vscode.EventEmitter<string>();
    readonly onAppConnected = this._onAppConnected.event;

    private _onStateChanged = new vscode.EventEmitter<boolean>();
    readonly onStateChanged = this._onStateChanged.event;

    constructor() {
        const config = vscode.workspace.getConfiguration('flutterLogger');
        this.maxLogs = config.get('maxLogs', 5000);
    }

    start(): void {
        console.log('LogListener.start() called, isListening =', this.isListening);
        if (this.isListening) {
            console.log('LogListener: Already listening, returning');
            return;
        }

        this.isListening = true;
        console.log('LogListener: Set isListening to true');

        // Listen to debug console output via debug adapter tracker
        // This is the primary way to intercept logs from Flutter apps
        const debugOutputListener = vscode.debug.registerDebugAdapterTrackerFactory('*', {
            createDebugAdapterTracker: (session: vscode.DebugSession) => {
                // Only track Dart/Flutter debug sessions
                if (session.type !== 'dart' && session.type !== 'flutter') {
                    return undefined;
                }
                
                return {
                    onDidSendMessage: (message: DebugProtocolMessage) => {
                        this.handleDebugMessage(message);
                    },
                };
            },
        });

        this.disposables.push(debugOutputListener);

        // Also listen to debug session custom events
        const customEventListener = vscode.debug.onDidReceiveDebugSessionCustomEvent((e) => {
            if (e.event === 'dart.log' || e.event === 'output') {
                const output = e.body?.message || e.body?.output || '';
                this.parseOutput(output);
            }
        });

        this.disposables.push(customEventListener);

        // Listen to debug console append events via output channel
        // This catches logs that might be sent differently
        const debugConsoleListener = vscode.debug.onDidStartDebugSession(() => {
            // Re-register tracker when debug session starts
            this._onStateChanged.fire(true);
        });

        this.disposables.push(debugConsoleListener);

        this._onStateChanged.fire(true);
        vscode.window.showInformationMessage('Flutter Logger: Listening for logs...');
    }

    stop(): void {
        this.isListening = false;
        this.disposables.forEach((d) => d.dispose());
        this.disposables = [];
        this._onStateChanged.fire(false);
        vscode.window.showInformationMessage('Flutter Logger: Stopped listening');
    }

    private handleDebugMessage(message: DebugProtocolMessage): void {
        if (message.type === 'event' && message.event === 'output') {
            const outputMessage = message as OutputEventMessage;
            const output = outputMessage.body?.output || '';
            
            // Process ALL output - don't filter by category
            // The LOG_TAG will identify our logs
            this.parseOutput(output);
        }
    }

    private parseOutput(output: string): void {
        if (!output) {
            return;
        }

        // Split output into lines and process each
        const lines = output.split('\n');
        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.includes(LOG_TAG)) {
                this.processLogLine(trimmed);
            }
        }
    }

    private processLogLine(line: string): void {
        try {
            // Extract JSON after the tag
            const tagIndex = line.indexOf(LOG_TAG);
            if (tagIndex === -1) {
                return;
            }

            // Get everything after the tag
            let jsonStr = line.substring(tagIndex + LOG_TAG.length);
            
            // Clean up any trailing characters that might be added by the debug adapter
            // Sometimes there are extra characters or whitespace
            jsonStr = jsonStr.trim();
            
            // Find the end of JSON object (handle nested braces)
            let braceCount = 0;
            let jsonEnd = -1;
            for (let i = 0; i < jsonStr.length; i++) {
                if (jsonStr[i] === '{') {
                    braceCount++;
                } else if (jsonStr[i] === '}') {
                    braceCount--;
                    if (braceCount === 0) {
                        jsonEnd = i + 1;
                        break;
                    }
                }
            }
            
            if (jsonEnd > 0) {
                jsonStr = jsonStr.substring(0, jsonEnd);
            }

            const raw: RawLogMessage = JSON.parse(jsonStr);

            if (raw.type === 'appInfo') {
                this.handleAppInfo(raw);
            } else if (raw.type === 'log') {
                this.handleLog(raw);
            } else if (raw.type === 'clear') {
                this.clearLogs();
            }
        } catch (error) {
            // Log parse errors for debugging (but don't show to user)
            console.log('Flutter Logger: Failed to parse log line:', error);
        }
    }

    private handleAppInfo(raw: RawLogMessage): void {
        const appName = raw.appName || 'Unknown App';
        this.apps.set(appName, {
            platform: raw.platform || 'unknown',
            lastSeen: new Date(),
        });
        this._onAppConnected.fire(appName);
    }

    private handleLog(raw: RawLogMessage): void {
        const entry = parseLogEntry(raw);
        if (entry) {
            this.logs.push(entry);

            // Enforce max logs limit
            if (this.logs.length > this.maxLogs) {
                this.logs.shift();
            }

            // Update app last seen
            if (entry.appName && this.apps.has(entry.appName)) {
                const app = this.apps.get(entry.appName)!;
                app.lastSeen = new Date();
            }

            this._onLogReceived.fire(entry);
        }
    }

    clearLogs(): void {
        this.logs = [];
        this._onLogsCleared.fire();
    }

    get allLogs(): LogEntry[] {
        return [...this.logs];
    }

    get connectedApps(): Map<string, { platform: string; lastSeen: Date }> {
        return new Map(this.apps);
    }

    get listening(): boolean {
        return this.isListening;
    }

    filterLogs(options: {
        minLevel?: LogLevel;
        appName?: string;
        search?: string;
    }): LogEntry[] {
        return this.logs.filter((log) => {
            if (options.minLevel !== undefined && log.level < options.minLevel) {
                return false;
            }
            if (options.appName && log.appName !== options.appName) {
                return false;
            }
            if (options.search) {
                const searchLower = options.search.toLowerCase();
                const messageMatch = log.message.toLowerCase().includes(searchLower);
                const tagMatch = log.tag?.toLowerCase().includes(searchLower) || false;
                const stackMatch = log.stackTrace?.toLowerCase().includes(searchLower) || false;
                if (!messageMatch && !tagMatch && !stackMatch) {
                    return false;
                }
            }
            return true;
        });
    }

    dispose(): void {
        this.stop();
        this._onLogReceived.dispose();
        this._onLogsCleared.dispose();
        this._onAppConnected.dispose();
        this._onStateChanged.dispose();
    }
}

// Debug protocol message types
interface DebugProtocolMessage {
    type: string;
    event?: string;
    body?: unknown;
}

interface OutputEventMessage extends DebugProtocolMessage {
    body?: {
        output?: string;
        category?: string;
    };
}
