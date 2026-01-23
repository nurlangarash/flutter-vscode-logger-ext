import * as vscode from 'vscode';
import { LogEntry } from './logEntry';
import { LogLevel, LogLevelNames } from './logLevel';

export class LogStatsPanel {
    public static currentPanel: LogStatsPanel | undefined;
    private readonly _panel: vscode.WebviewPanel;
    private _disposables: vscode.Disposable[] = [];

    public static createOrShow(context: vscode.ExtensionContext, logs: LogEntry[]) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        if (LogStatsPanel.currentPanel) {
            LogStatsPanel.currentPanel._panel.reveal(column);
            LogStatsPanel.currentPanel._update(logs);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'logStats',
            'Log Statistics',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
            }
        );

        LogStatsPanel.currentPanel = new LogStatsPanel(panel, logs);
    }

    private constructor(panel: vscode.WebviewPanel, logs: LogEntry[]) {
        this._panel = panel;
        this._update(logs);

        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    }

    public dispose() {
        LogStatsPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }

    private _update(logs: LogEntry[]) {
        this._panel.webview.html = this._getHtmlForWebview(logs);
    }

    private _getHtmlForWebview(logs: LogEntry[]): string {
        // Calculate statistics
        const totalLogs = logs.length;
        const levelCounts: Record<number, number> = {
            [LogLevel.Debug]: 0,
            [LogLevel.Info]: 0,
            [LogLevel.Warning]: 0,
            [LogLevel.Error]: 0,
            [LogLevel.Fatal]: 0,
        };

        const tagCounts: Record<string, number> = {};
        const appCounts: Record<string, number> = {};
        const hourCounts: Record<number, number> = {};

        for (let i = 0; i < 24; i++) {
            hourCounts[i] = 0;
        }

        logs.forEach(log => {
            levelCounts[log.level]++;

            if (log.tag) {
                tagCounts[log.tag] = (tagCounts[log.tag] || 0) + 1;
            }

            appCounts[log.appName] = (appCounts[log.appName] || 0) + 1;

            const timestamp = log.timestamp instanceof Date ? log.timestamp : new Date(log.timestamp);
            const hour = timestamp.getHours();
            hourCounts[hour]++;
        });

        const topTags = Object.entries(tagCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10);

        const levelColors: Record<number, string> = {
            [LogLevel.Debug]: '#6B7280',
            [LogLevel.Info]: '#3B82F6',
            [LogLevel.Warning]: '#F59E0B',
            [LogLevel.Error]: '#EF4444',
            [LogLevel.Fatal]: '#8B5CF6',
        };

        const maxHourCount = Math.max(...Object.values(hourCounts), 1);

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Log Statistics</title>
    <style>
        :root {
            --bg-primary: #0D1117;
            --bg-secondary: #161B22;
            --bg-tertiary: #21262D;
            --text-primary: #E6EDF3;
            --text-secondary: #8B949E;
            --text-muted: #6E7681;
            --border-color: #30363D;
            --accent: #58A6FF;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif;
            background: var(--bg-primary);
            color: var(--text-primary);
            padding: 24px;
            line-height: 1.6;
        }

        .header {
            text-align: center;
            margin-bottom: 32px;
            padding-bottom: 24px;
            border-bottom: 1px solid var(--border-color);
        }

        .header h1 {
            font-size: 28px;
            font-weight: 600;
            margin-bottom: 8px;
            background: linear-gradient(135deg, #58A6FF, #A371F7);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
        }

        .header p {
            color: var(--text-secondary);
            font-size: 14px;
        }

        .total-badge {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 24px;
            background: linear-gradient(135deg, var(--bg-secondary), var(--bg-tertiary));
            border: 1px solid var(--border-color);
            border-radius: 16px;
            margin-top: 16px;
        }

        .total-badge .number {
            font-size: 32px;
            font-weight: 700;
            color: var(--accent);
        }

        .total-badge .label {
            font-size: 14px;
            color: var(--text-secondary);
        }

        .grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
            gap: 24px;
            margin-bottom: 32px;
        }

        .card {
            background: var(--bg-secondary);
            border: 1px solid var(--border-color);
            border-radius: 16px;
            padding: 24px;
            transition: all 0.2s ease;
        }

        .card:hover {
            border-color: var(--accent);
            box-shadow: 0 0 24px rgba(88, 166, 255, 0.1);
        }

        .card-title {
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: var(--text-secondary);
            margin-bottom: 16px;
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .card-title svg {
            width: 16px;
            height: 16px;
            opacity: 0.7;
        }

        /* Level distribution */
        .level-bars {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .level-bar {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .level-name {
            width: 70px;
            font-size: 13px;
            font-weight: 500;
        }

        .bar-container {
            flex: 1;
            height: 24px;
            background: var(--bg-tertiary);
            border-radius: 6px;
            overflow: hidden;
            position: relative;
        }

        .bar-fill {
            height: 100%;
            border-radius: 6px;
            transition: width 0.5s ease;
        }

        .bar-count {
            width: 50px;
            text-align: right;
            font-size: 13px;
            font-weight: 600;
            color: var(--text-secondary);
        }

        /* Time chart */
        .time-chart {
            display: flex;
            align-items: flex-end;
            gap: 4px;
            height: 120px;
            padding-top: 20px;
        }

        .time-bar {
            flex: 1;
            background: var(--accent);
            border-radius: 4px 4px 0 0;
            position: relative;
            transition: all 0.3s ease;
            opacity: 0.6;
        }

        .time-bar:hover {
            opacity: 1;
        }

        .time-bar::after {
            content: attr(data-hour);
            position: absolute;
            bottom: -20px;
            left: 50%;
            transform: translateX(-50%);
            font-size: 9px;
            color: var(--text-muted);
        }

        /* Tags list */
        .tags-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .tag-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: var(--bg-tertiary);
            border-radius: 8px;
        }

        .tag-name {
            font-size: 13px;
            font-weight: 500;
        }

        .tag-count {
            font-size: 12px;
            color: var(--accent);
            font-weight: 600;
        }

        /* Apps list */
        .apps-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
            gap: 12px;
        }

        .app-card {
            text-align: center;
            padding: 16px;
            background: var(--bg-tertiary);
            border-radius: 12px;
        }

        .app-name {
            font-size: 12px;
            color: var(--text-secondary);
            margin-bottom: 4px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .app-count {
            font-size: 24px;
            font-weight: 700;
            color: var(--accent);
        }

        .empty-state {
            text-align: center;
            padding: 32px;
            color: var(--text-muted);
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>Log Statistics</h1>
        <p>Analysis of your Flutter application logs</p>
        <div class="total-badge">
            <span class="number">${totalLogs}</span>
            <span class="label">Total Logs</span>
        </div>
    </div>

    ${totalLogs === 0 ? `
    <div class="empty-state">
        <p>No logs to analyze. Run your Flutter app to collect logs.</p>
    </div>
    ` : `
    <div class="grid">
        <!-- Level Distribution -->
        <div class="card">
            <div class="card-title">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                Log Levels
            </div>
            <div class="level-bars">
                ${Object.entries(levelCounts).map(([level, count]) => {
                    const percent = totalLogs > 0 ? (count / totalLogs) * 100 : 0;
                    const color = levelColors[parseInt(level)];
                    const name = LogLevelNames[parseInt(level)];
                    return `
                    <div class="level-bar">
                        <span class="level-name" style="color: ${color}">${name}</span>
                        <div class="bar-container">
                            <div class="bar-fill" style="width: ${percent}%; background: ${color}"></div>
                        </div>
                        <span class="bar-count">${count}</span>
                    </div>
                    `;
                }).join('')}
            </div>
        </div>

        <!-- Time Distribution -->
        <div class="card">
            <div class="card-title">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Activity by Hour
            </div>
            <div class="time-chart">
                ${Object.entries(hourCounts).map(([hour, count]) => {
                    const height = maxHourCount > 0 ? (count / maxHourCount) * 100 : 0;
                    return `<div class="time-bar" style="height: ${Math.max(height, 2)}%" data-hour="${hour}:00" title="${count} logs at ${hour}:00"></div>`;
                }).join('')}
            </div>
        </div>

        <!-- Top Tags -->
        <div class="card">
            <div class="card-title">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
                </svg>
                Top Tags
            </div>
            ${topTags.length > 0 ? `
            <div class="tags-list">
                ${topTags.map(([tag, count]) => `
                <div class="tag-item">
                    <span class="tag-name">#${tag}</span>
                    <span class="tag-count">${count}</span>
                </div>
                `).join('')}
            </div>
            ` : `
            <div class="empty-state" style="padding: 16px">
                <p>No tags in logs</p>
            </div>
            `}
        </div>

        <!-- Apps -->
        <div class="card">
            <div class="card-title">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                Apps
            </div>
            <div class="apps-grid">
                ${Object.entries(appCounts).map(([app, count]) => `
                <div class="app-card">
                    <div class="app-name" title="${app}">${app}</div>
                    <div class="app-count">${count}</div>
                </div>
                `).join('')}
            </div>
        </div>
    </div>

    <!-- Quick Stats -->
    <div class="grid">
        <div class="card">
            <div class="card-title">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Quick Stats
            </div>
            <div class="apps-grid">
                <div class="app-card">
                    <div class="app-name">Error Rate</div>
                    <div class="app-count" style="color: ${levelCounts[LogLevel.Error] > 0 ? '#EF4444' : '#3FB950'}">
                        ${totalLogs > 0 ? ((levelCounts[LogLevel.Error] + levelCounts[LogLevel.Fatal]) / totalLogs * 100).toFixed(1) : 0}%
                    </div>
                </div>
                <div class="app-card">
                    <div class="app-name">With Stack Trace</div>
                    <div class="app-count">${logs.filter(l => l.stackTrace).length}</div>
                </div>
                <div class="app-card">
                    <div class="app-name">With Extra Data</div>
                    <div class="app-count">${logs.filter(l => l.extra && Object.keys(l.extra).length > 0).length}</div>
                </div>
                <div class="app-card">
                    <div class="app-name">Unique Tags</div>
                    <div class="app-count">${Object.keys(tagCounts).length}</div>
                </div>
            </div>
        </div>
    </div>
    `}
</body>
</html>`;
    }
}
