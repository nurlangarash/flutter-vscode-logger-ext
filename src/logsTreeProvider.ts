import * as vscode from 'vscode';
import { LogEntry } from './logEntry';
import { LogLevel, LogLevelNames } from './logLevel';
import { LogListener } from './logListener';

export class LogsTreeProvider implements vscode.TreeDataProvider<LogTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<LogTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private filterLevel: LogLevel = LogLevel.Debug;
    private searchTerm: string = '';
    private selectedApp: string | undefined;

    constructor(private logListener: LogListener) {
        logListener.onLogReceived(() => this.refresh());
        logListener.onLogsCleared(() => this.refresh());
        logListener.onStateChanged(() => this.refresh());
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    setFilterLevel(level: LogLevel): void {
        this.filterLevel = level;
        this.refresh();
    }

    setSearchTerm(term: string): void {
        this.searchTerm = term;
        this.refresh();
    }

    setSelectedApp(appName: string | undefined): void {
        this.selectedApp = appName;
        this.refresh();
    }

    getTreeItem(element: LogTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: LogTreeItem): Thenable<LogTreeItem[]> {
        // No children - all details shown in detail panel when clicked
        if (element) {
            return Promise.resolve([]);
        }

        const isListening = this.logListener.listening;
        console.log('LogsTreeProvider.getChildren: isListening =', isListening);

        if (!isListening) {
            return Promise.resolve([
                new LogTreeItem(
                    'Not listening - click play to start',
                    '',
                    vscode.TreeItemCollapsibleState.None,
                    undefined,
                    'info'
                ),
            ]);
        }

        const logs = this.logListener.filterLogs({
            minLevel: this.filterLevel,
            appName: this.selectedApp,
            search: this.searchTerm || undefined,
        });

        if (logs.length === 0) {
            const message = this.searchTerm || this.filterLevel > LogLevel.Debug
                ? 'No logs match the current filters'
                : 'No logs yet - run your Flutter app';
            return Promise.resolve([
                new LogTreeItem(
                    message,
                    '',
                    vscode.TreeItemCollapsibleState.None,
                    undefined,
                    'info'
                ),
            ]);
        }

        const config = vscode.workspace.getConfiguration('flutterLogger');
        const showTimestamp = config.get('showTimestamp', true);
        const compactMode = config.get('compactMode', false);
        const timestampFormat = config.get('timestampFormat', 'time') as string;

        // Show logs in reverse order (newest first)
        return Promise.resolve(
            logs
                .slice()
                .reverse()
                .map((log) => {
                    let label = '';

                    if (showTimestamp) {
                        const timestamp = log.timestamp instanceof Date
                            ? log.timestamp
                            : new Date(log.timestamp);

                        switch (timestampFormat) {
                            case 'relative':
                                label = `[${this.getRelativeTime(timestamp)}] `;
                                break;
                            case 'datetime':
                                label = `[${timestamp.toLocaleString()}] `;
                                break;
                            default: // 'time'
                                label = `[${timestamp.toLocaleTimeString()}] `;
                                break;
                        }
                    }

                    label += `${log.emoji} `;

                    if (log.tag) {
                        label += `[${log.tag}] `;
                    }

                    let message = log.message;
                    if (compactMode && message.length > 80) {
                        message = message.substring(0, 77) + '...';
                    }
                    label += message;

                    // Create description with additional info
                    const description = log.appName;

                    return new LogTreeItem(
                        label,
                        description,
                        vscode.TreeItemCollapsibleState.None,
                        log,
                        'log'
                    );
                })
        );
    }

    private getRelativeTime(date: Date): string {
        const now = new Date();
        const diff = now.getTime() - date.getTime();
        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);

        if (seconds < 60) return 'now';
        if (minutes < 60) return `${minutes}m`;
        if (hours < 24) return `${hours}h`;
        return `${Math.floor(hours / 24)}d`;
    }
}

export class LogTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly description: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly log: LogEntry | undefined,
        public readonly type: 'log' | 'stacktrace' | 'info' | 'extra'
    ) {
        super(label, collapsibleState);
        this.tooltip = this.getTooltip();
        this.contextValue = type;

        // Add click handler to open detail panel for log items
        if (type === 'log' && log) {
            this.command = {
                command: 'flutterLogger.showLogDetail',
                title: 'Show Log Details',
                arguments: [log],
            };

            const config = vscode.workspace.getConfiguration('flutterLogger');
            const colorize = config.get('colorize', true);

            if (colorize) {
                switch (log.level) {
                    case LogLevel.Debug:
                        this.iconPath = new vscode.ThemeIcon(
                            'debug',
                            new vscode.ThemeColor('charts.gray')
                        );
                        break;
                    case LogLevel.Info:
                        this.iconPath = new vscode.ThemeIcon(
                            'info',
                            new vscode.ThemeColor('charts.blue')
                        );
                        break;
                    case LogLevel.Warning:
                        this.iconPath = new vscode.ThemeIcon(
                            'warning',
                            new vscode.ThemeColor('charts.orange')
                        );
                        break;
                    case LogLevel.Error:
                        this.iconPath = new vscode.ThemeIcon(
                            'error',
                            new vscode.ThemeColor('charts.red')
                        );
                        break;
                    case LogLevel.Fatal:
                        this.iconPath = new vscode.ThemeIcon(
                            'flame',
                            new vscode.ThemeColor('charts.purple')
                        );
                        break;
                }
            }

            // Add indicators for extra data and stack trace
            if (log.stackTrace || (log.extra && Object.keys(log.extra).length > 0)) {
                this.resourceUri = vscode.Uri.parse(`flutter-log:${log.stackTrace ? 'stacktrace' : ''}${log.extra ? 'extra' : ''}`);
            }
        } else if (type === 'stacktrace') {
            this.iconPath = new vscode.ThemeIcon('symbol-method');
        } else if (type === 'extra') {
            this.iconPath = new vscode.ThemeIcon('json');
        } else if (type === 'info') {
            this.iconPath = new vscode.ThemeIcon('info');
        }
    }

    private getTooltip(): vscode.MarkdownString | string {
        if (!this.log) {
            return this.label;
        }

        const timestamp = this.log.timestamp instanceof Date
            ? this.log.timestamp
            : new Date(this.log.timestamp);

        const md = new vscode.MarkdownString();
        md.isTrusted = true;

        // Header with level badge
        const levelColors: Record<number, string> = {
            [LogLevel.Debug]: '$(debug) Debug',
            [LogLevel.Info]: '$(info) Info',
            [LogLevel.Warning]: '$(warning) Warning',
            [LogLevel.Error]: '$(error) Error',
            [LogLevel.Fatal]: '$(flame) Fatal',
        };

        md.appendMarkdown(`### ${levelColors[this.log.level]}\n\n`);
        md.appendMarkdown(`**Time:** ${timestamp.toLocaleString()}\n\n`);
        md.appendMarkdown(`**App:** ${this.log.appName}\n\n`);

        if (this.log.tag) {
            md.appendMarkdown(`**Tag:** \`${this.log.tag}\`\n\n`);
        }

        md.appendMarkdown(`---\n\n`);
        md.appendMarkdown(`**Message:**\n\`\`\`\n${this.log.message}\n\`\`\`\n\n`);

        if (this.log.extra && Object.keys(this.log.extra).length > 0) {
            md.appendMarkdown(`**Extra Data:** $(json) Included\n\n`);
        }

        if (this.log.stackTrace) {
            md.appendMarkdown(`**Stack Trace:** $(symbol-method) Included\n\n`);
        }

        md.appendMarkdown(`---\n*Click to view details*`);

        return md;
    }
}
