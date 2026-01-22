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
        if (this.isListening) {
            return;
        }

        this.isListening = true;

        // Listen to debug console output
        const debugOutputListener = vscode.debug.registerDebugAdapterTrackerFactory('*', {
            createDebugAdapterTracker: () => ({
                onDidSendMessage: (message: DebugProtocolMessage) => {
                    this.handleDebugMessage(message);
                },
            }),
        });

        this.disposables.push(debugOutputListener);

        // Also listen to output channel events (for non-debug scenarios)
        const outputListener = vscode.debug.onDidReceiveDebugSessionCustomEvent((e) => {
            if (e.event === 'output') {
                this.parseOutput(e.body?.output || '');
            }
        });

        this.disposables.push(outputListener);

        this._onStateChanged.fire(true);
        vscode.window.showInformationMessage('Flutter Logger: Listening for logs...');
    }

    stop(): void {
        this.isListening = false;
        this.disposables.forEach((d) => d.dispose());
        this.disposables = [];
        this._onStateChanged.fire(false);
    }

    private handleDebugMessage(message: DebugProtocolMessage): void {
        if (message.type === 'event' && message.event === 'output') {
            const output = (message as OutputEventMessage).body?.output || '';
            this.parseOutput(output);
        }
    }

    private parseOutput(output: string): void {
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

            const jsonStr = line.substring(tagIndex + LOG_TAG.length);
            const raw: RawLogMessage = JSON.parse(jsonStr);

            if (raw.type === 'appInfo') {
                this.handleAppInfo(raw);
            } else if (raw.type === 'log') {
                this.handleLog(raw);
            } else if (raw.type === 'clear') {
                this.clearLogs();
            }
        } catch {
            // Ignore parse errors - not all lines are logs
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
