import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { LogLevelNames } from './logLevel';
import { LogListener } from './logListener';
import { LogsTreeProvider } from './logsTreeProvider';

let logListener: LogListener;
let logsTreeProvider: LogsTreeProvider;

export async function activate(context: vscode.ExtensionContext) {
    console.log('Flutter Logger extension is now active!');

    // Initialize context to prevent duplicate buttons - set initial state
    // MUST await to prevent race condition where both buttons appear
    await vscode.commands.executeCommand(
        'setContext',
        'flutterLogger.serverRunning',
        false
    );

    // Initialize log listener
    logListener = new LogListener();

    // Initialize tree provider
    logsTreeProvider = new LogsTreeProvider(logListener);

    // Register tree view
    const logsTreeView = vscode.window.createTreeView('flutterLoggerLogs', {
        treeDataProvider: logsTreeProvider,
        showCollapseAll: true,
    });

    // Register commands
    const startListeningCmd = vscode.commands.registerCommand(
        'flutterLogger.startServer',
        () => {
            logListener.start();
            vscode.commands.executeCommand(
                'setContext',
                'flutterLogger.serverRunning',
                true
            );
        }
    );

    const stopListeningCmd = vscode.commands.registerCommand(
        'flutterLogger.stopServer',
        () => {
            logListener.stop();
            vscode.commands.executeCommand(
                'setContext',
                'flutterLogger.serverRunning',
                false
            );
        }
    );

    const clearLogsCmd = vscode.commands.registerCommand(
        'flutterLogger.clearLogs',
        () => {
            logListener.clearLogs();
            vscode.window.showInformationMessage('Logs cleared');
        }
    );

    const showLogsCmd = vscode.commands.registerCommand(
        'flutterLogger.showLogs',
        () => {
            vscode.commands.executeCommand('flutterLoggerLogs.focus');
        }
    );

    const filterByLevelCmd = vscode.commands.registerCommand(
        'flutterLogger.filterByLevel',
        async () => {
            const levels = Object.entries(LogLevelNames).map(([value, name]) => ({
                label: name,
                value: parseInt(value),
            }));

            const selected = await vscode.window.showQuickPick(
                levels.map((l) => l.label),
                {
                    placeHolder: 'Select minimum log level to show',
                }
            );

            if (selected) {
                const level = levels.find((l) => l.label === selected);
                if (level) {
                    logsTreeProvider.setFilterLevel(level.value);
                    vscode.window.showInformationMessage(
                        `Showing logs: ${selected} and above`
                    );
                }
            }
        }
    );

    const searchLogsCmd = vscode.commands.registerCommand(
        'flutterLogger.searchLogs',
        async () => {
            const searchTerm = await vscode.window.showInputBox({
                placeHolder: 'Enter search term...',
                prompt: 'Search in log messages, tags, and stack traces',
            });

            if (searchTerm !== undefined) {
                logsTreeProvider.setSearchTerm(searchTerm);
                if (searchTerm) {
                    vscode.window.showInformationMessage(
                        `Filtering logs by: "${searchTerm}"`
                    );
                } else {
                    vscode.window.showInformationMessage('Search filter cleared');
                }
            }
        }
    );

    const exportLogsCmd = vscode.commands.registerCommand(
        'flutterLogger.exportLogs',
        async () => {
            const logs = logListener.allLogs;
            if (logs.length === 0) {
                vscode.window.showWarningMessage('No logs to export');
                return;
            }

            const options: vscode.SaveDialogOptions = {
                defaultUri: vscode.Uri.file('flutter_logs.json'),
                filters: {
                    JSON: ['json'],
                    Text: ['txt'],
                },
            };

            const uri = await vscode.window.showSaveDialog(options);
            if (uri) {
                const ext = path.extname(uri.fsPath);
                let content: string;

                if (ext === '.json') {
                    content = JSON.stringify(logs, null, 2);
                } else {
                    content = logs
                        .map(
                            (log) =>
                                `[${log.timestamp.toISOString()}] [${LogLevelNames[log.level]}]${
                                    log.tag ? ` [${log.tag}]` : ''
                                } ${log.message}${
                                    log.stackTrace ? '\n' + log.stackTrace : ''
                                }`
                        )
                        .join('\n');
                }

                fs.writeFileSync(uri.fsPath, content);
                vscode.window.showInformationMessage(
                    `Exported ${logs.length} logs to ${uri.fsPath}`
                );
            }
        }
    );

    const refreshCmd = vscode.commands.registerCommand(
        'flutterLogger.refresh',
        () => {
            logsTreeProvider.refresh();
        }
    );

    // Update context when state changes
    logListener.onStateChanged((listening) => {
        vscode.commands.executeCommand(
            'setContext',
            'flutterLogger.serverRunning',
            listening
        );
    });

    // Auto-start listening if configured
    const config = vscode.workspace.getConfiguration('flutterLogger');
    if (config.get('autoStart', true)) {
        // Small delay to ensure extension is fully loaded
        setTimeout(() => {
            logListener.start();
            vscode.commands.executeCommand(
                'setContext',
                'flutterLogger.serverRunning',
                true
            );
        }, 100);
    }

    // Register all disposables
    context.subscriptions.push(
        logsTreeView,
        startListeningCmd,
        stopListeningCmd,
        clearLogsCmd,
        showLogsCmd,
        filterByLevelCmd,
        searchLogsCmd,
        exportLogsCmd,
        refreshCmd,
        logListener
    );
}

export function deactivate() {
    if (logListener) {
        logListener.dispose();
    }
}
