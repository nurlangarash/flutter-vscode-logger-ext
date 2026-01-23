import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { LogDetailPanel } from './logDetailPanel';
import { LogLevel, LogLevelNames } from './logLevel';
import { LogListener } from './logListener';
import { LogsTreeProvider } from './logsTreeProvider';
import { LogStatsPanel } from './logStatsPanel';

let logListener: LogListener;
let logsTreeProvider: LogsTreeProvider;

export async function activate(context: vscode.ExtensionContext) {
    console.log('=== Flutter Logger extension activating ===');

    // Initialize log listener
    logListener = new LogListener();
    console.log('LogListener created');

    // Initialize tree provider
    logsTreeProvider = new LogsTreeProvider(logListener);
    console.log('LogsTreeProvider created');

    // Always start listening immediately
    console.log('Starting listener...');
    logListener.start();
    console.log('Listener started, isListening =', logListener.listening);

    // Register tree view
    const logsTreeView = vscode.window.createTreeView('flutterLoggerLogs', {
        treeDataProvider: logsTreeProvider,
        showCollapseAll: true,
    });
    console.log('TreeView created');

    // Set context to show stop button
    await vscode.commands.executeCommand(
        'setContext',
        'flutterLogger.serverRunning',
        true
    );
    console.log('Context set to serverRunning = true');

    // Refresh tree
    logsTreeProvider.refresh();
    console.log('Tree refreshed');

    // Handle tree item selection - open detail panel when log item is selected
    logsTreeView.onDidChangeSelection((event) => {
        if (event.selection.length > 0) {
            const item = event.selection[0];
            if (item.type === 'log' && item.log) {
                const log = item.log;
                if (log.timestamp && !(log.timestamp instanceof Date)) {
                    log.timestamp = new Date(log.timestamp);
                }
                // Pass all logs for navigation
                const allLogs = logListener.allLogs.slice().reverse();
                LogDetailPanel.createOrShow(context, log, allLogs);
            }
        }
    });

    // Register commands
    const startListeningCmd = vscode.commands.registerCommand(
        'flutterLogger.startServer',
        async () => {
            console.log('Flutter Logger: startServer command triggered');
            logListener.start();
            console.log('Flutter Logger: After start(), isListening =', logListener.listening);
            await vscode.commands.executeCommand(
                'setContext',
                'flutterLogger.serverRunning',
                true
            );
            console.log('Flutter Logger: Context set, refreshing tree...');
            logsTreeProvider.refresh();
        }
    );

    const stopListeningCmd = vscode.commands.registerCommand(
        'flutterLogger.stopServer',
        async () => {
            logListener.stop();
            await vscode.commands.executeCommand(
                'setContext',
                'flutterLogger.serverRunning',
                false
            );
            logsTreeProvider.refresh();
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

            // Ask for format
            const format = await vscode.window.showQuickPick(
                [
                    { label: 'JSON', description: 'Structured JSON format with all data' },
                    { label: 'Text', description: 'Human-readable text format' },
                    { label: 'CSV', description: 'Comma-separated values for spreadsheets' },
                    { label: 'Markdown', description: 'Formatted markdown document' },
                ],
                { placeHolder: 'Select export format' }
            );

            if (!format) return;

            const defaultExt = format.label === 'JSON' ? 'json'
                : format.label === 'CSV' ? 'csv'
                : format.label === 'Markdown' ? 'md'
                : 'txt';

            const options: vscode.SaveDialogOptions = {
                defaultUri: vscode.Uri.file(`flutter_logs.${defaultExt}`),
                filters: {
                    [format.label]: [defaultExt],
                },
            };

            const uri = await vscode.window.showSaveDialog(options);
            if (uri) {
                let content: string;

                switch (format.label) {
                    case 'JSON':
                        content = JSON.stringify(logs.map(log => ({
                            level: LogLevelNames[log.level],
                            timestamp: log.timestamp instanceof Date ? log.timestamp.toISOString() : log.timestamp,
                            appName: log.appName,
                            tag: log.tag,
                            message: log.message,
                            extra: log.extra,
                            stackTrace: log.stackTrace,
                        })), null, 2);
                        break;
                    case 'CSV':
                        const headers = ['Timestamp', 'Level', 'App', 'Tag', 'Message'];
                        const rows = logs.map(log => [
                            log.timestamp instanceof Date ? log.timestamp.toISOString() : String(log.timestamp),
                            LogLevelNames[log.level],
                            log.appName,
                            log.tag || '',
                            `"${(log.message || '').replace(/"/g, '""')}"`,
                        ].join(','));
                        content = [headers.join(','), ...rows].join('\n');
                        break;
                    case 'Markdown':
                        content = `# Flutter Logs Export\n\nExported: ${new Date().toLocaleString()}\nTotal Logs: ${logs.length}\n\n---\n\n`;
                        content += logs.map(log => {
                            const timestamp = log.timestamp instanceof Date ? log.timestamp : new Date(log.timestamp);
                            let md = `## ${LogLevelNames[log.level]} - ${timestamp.toLocaleString()}\n\n`;
                            if (log.tag) md += `**Tag:** \`${log.tag}\`\n\n`;
                            md += `**App:** ${log.appName}\n\n`;
                            md += `### Message\n\n\`\`\`\n${log.message}\n\`\`\`\n\n`;
                            if (log.extra && Object.keys(log.extra).length > 0) {
                                md += `### Extra Data\n\n\`\`\`json\n${JSON.stringify(log.extra, null, 2)}\n\`\`\`\n\n`;
                            }
                            if (log.stackTrace) {
                                md += `### Stack Trace\n\n\`\`\`\n${log.stackTrace}\n\`\`\`\n\n`;
                            }
                            md += '---\n\n';
                            return md;
                        }).join('');
                        break;
                    default: // Text
                        content = logs.map(log => {
                            const timestamp = log.timestamp instanceof Date ? log.timestamp : new Date(log.timestamp);
                            let text = `[${timestamp.toISOString()}] [${LogLevelNames[log.level]}]`;
                            if (log.tag) text += ` [${log.tag}]`;
                            text += ` ${log.message}`;
                            if (log.extra && Object.keys(log.extra).length > 0) {
                                text += `\n  Extra: ${JSON.stringify(log.extra)}`;
                            }
                            if (log.stackTrace) {
                                text += '\n  Stack Trace:\n    ' + log.stackTrace.split('\n').join('\n    ');
                            }
                            return text;
                        }).join('\n\n');
                        break;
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

    // Show log detail panel when clicking on a log
    const showLogDetailCmd = vscode.commands.registerCommand(
        'flutterLogger.showLogDetail',
        (log) => {
            console.log('=== showLogDetail command called ===');
            if (log) {
                try {
                    // Ensure timestamp is a Date object
                    if (log.timestamp && !(log.timestamp instanceof Date)) {
                        log.timestamp = new Date(log.timestamp);
                    }
                    // Pass all logs for navigation
                    const allLogs = logListener.allLogs.slice().reverse();
                    LogDetailPanel.createOrShow(context, log, allLogs);
                } catch (error) {
                    console.error('Error creating LogDetailPanel:', error);
                    vscode.window.showErrorMessage(`Error: ${error}`);
                }
            } else {
                vscode.window.showWarningMessage('No log data provided');
            }
        }
    );

    // Copy log to clipboard (from context menu)
    const copyLogCmd = vscode.commands.registerCommand(
        'flutterLogger.copyLog',
        (item) => {
            if (item && item.log) {
                const log = item.log;
                const text = JSON.stringify({
                    level: LogLevelNames[log.level],
                    timestamp: log.timestamp instanceof Date ? log.timestamp.toISOString() : log.timestamp,
                    appName: log.appName,
                    tag: log.tag,
                    message: log.message,
                    extra: log.extra,
                    stackTrace: log.stackTrace,
                }, null, 2);
                vscode.env.clipboard.writeText(text);
                vscode.window.showInformationMessage('Log copied to clipboard');
            }
        }
    );

    // Copy message only
    const copyMessageCmd = vscode.commands.registerCommand(
        'flutterLogger.copyMessage',
        (item) => {
            if (item && item.log) {
                vscode.env.clipboard.writeText(item.log.message);
                vscode.window.showInformationMessage('Message copied to clipboard');
            }
        }
    );

    // Show statistics panel
    const showStatsCmd = vscode.commands.registerCommand(
        'flutterLogger.showStats',
        () => {
            const logs = logListener.allLogs;
            LogStatsPanel.createOrShow(context, logs);
        }
    );

    // Filter by tag
    const filterByTagCmd = vscode.commands.registerCommand(
        'flutterLogger.filterByTag',
        async () => {
            const logs = logListener.allLogs;
            const tags = [...new Set(logs.filter(l => l.tag).map(l => l.tag!))];

            if (tags.length === 0) {
                vscode.window.showInformationMessage('No tags found in logs');
                return;
            }

            const selected = await vscode.window.showQuickPick(
                ['All Tags', ...tags],
                { placeHolder: 'Select tag to filter by' }
            );

            if (selected) {
                logsTreeProvider.setSearchTerm(selected === 'All Tags' ? '' : selected);
            }
        }
    );

    // Quick filter - Errors only
    const showErrorsOnlyCmd = vscode.commands.registerCommand(
        'flutterLogger.showErrorsOnly',
        () => {
            logsTreeProvider.setFilterLevel(LogLevel.Error);
            vscode.window.showInformationMessage('Showing errors and fatal only');
        }
    );

    // Quick filter - Warnings and above
    const showWarningsAndAboveCmd = vscode.commands.registerCommand(
        'flutterLogger.showWarningsAndAbove',
        () => {
            logsTreeProvider.setFilterLevel(LogLevel.Warning);
            vscode.window.showInformationMessage('Showing warnings, errors, and fatal');
        }
    );

    // Reset all filters
    const resetFiltersCmd = vscode.commands.registerCommand(
        'flutterLogger.resetFilters',
        () => {
            logsTreeProvider.setFilterLevel(LogLevel.Debug);
            logsTreeProvider.setSearchTerm('');
            logsTreeProvider.setSelectedApp(undefined);
            vscode.window.showInformationMessage('All filters reset');
        }
    );

    // Update context when state changes
    logListener.onStateChanged((listening) => {
        vscode.commands.executeCommand(
            'setContext',
            'flutterLogger.serverRunning',
            listening
        );
        logsTreeProvider.refresh();
    });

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
        showLogDetailCmd,
        copyLogCmd,
        copyMessageCmd,
        showStatsCmd,
        filterByTagCmd,
        showErrorsOnlyCmd,
        showWarningsAndAboveCmd,
        resetFiltersCmd,
        logListener
    );
}

export function deactivate() {
    if (logListener) {
        logListener.dispose();
    }
}
