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
        if (element) {
            const children: LogTreeItem[] = [];

            // Show extra data as formatted JSON
            if (element.log?.extra && Object.keys(element.log.extra).length > 0) {
                const formattedJson = JSON.stringify(element.log.extra, null, 2);
                const lines = formattedJson.split('\n');
                lines.forEach((line) => {
                    children.push(
                        new LogTreeItem(
                            line,
                            '',
                            vscode.TreeItemCollapsibleState.None,
                            undefined,
                            'extra'
                        )
                    );
                });
            }

            // Show stack trace as children
            if (element.log?.stackTrace) {
                const lines = element.log.stackTrace.split('\n').filter((l) => l.trim());
                lines.forEach((line) => {
                    children.push(
                        new LogTreeItem(
                            line.trim(),
                            '',
                            vscode.TreeItemCollapsibleState.None,
                            undefined,
                            'stacktrace'
                        )
                    );
                });
            }

            return Promise.resolve(children);
        }

        if (!this.logListener.listening) {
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
            return Promise.resolve([
                new LogTreeItem(
                    'No logs yet - run your Flutter app',
                    '',
                    vscode.TreeItemCollapsibleState.None,
                    undefined,
                    'info'
                ),
            ]);
        }

        // Show logs in reverse order (newest first)
        return Promise.resolve(
            logs
                .slice()
                .reverse()
                .map((log) => {
                    const hasChildren = !!log.stackTrace || (log.extra && Object.keys(log.extra).length > 0);
                    const config = vscode.workspace.getConfiguration('flutterLogger');
                    const showTimestamp = config.get('showTimestamp', true);

                    let label = '';
                    if (showTimestamp) {
                        label = `[${log.timestamp.toLocaleTimeString()}] `;
                    }
                    label += `${log.emoji} `;
                    if (log.tag) {
                        label += `[${log.tag}] `;
                    }
                    label += log.message;

                    return new LogTreeItem(
                        label,
                        log.appName,
                        hasChildren
                            ? vscode.TreeItemCollapsibleState.Collapsed
                            : vscode.TreeItemCollapsibleState.None,
                        log,
                        'log'
                    );
                })
        );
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

        if (type === 'log' && log) {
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
        } else if (type === 'stacktrace') {
            this.iconPath = new vscode.ThemeIcon('symbol-method');
        } else if (type === 'extra') {
            this.iconPath = new vscode.ThemeIcon('json');
        } else if (type === 'info') {
            this.iconPath = new vscode.ThemeIcon('info');
        }
    }

    private getTooltip(): string {
        if (!this.log) {
            return this.label;
        }

        const parts = [
            `Level: ${LogLevelNames[this.log.level]}`,
            `Time: ${this.log.timestamp.toLocaleString()}`,
            `App: ${this.log.appName}`,
        ];

        if (this.log.tag) {
            parts.push(`Tag: ${this.log.tag}`);
        }

        parts.push('', `Message: ${this.log.message}`);

        if (this.log.extra) {
            parts.push('', `Extra: ${JSON.stringify(this.log.extra, null, 2)}`);
        }

        return parts.join('\n');
    }
}
