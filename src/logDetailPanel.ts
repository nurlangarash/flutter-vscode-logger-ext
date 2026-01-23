import * as vscode from 'vscode';
import { LogEntry } from './logEntry';
import { LogLevel, LogLevelNames } from './logLevel';

export class LogDetailPanel {
    public static currentPanel: LogDetailPanel | undefined;
    private readonly _panel: vscode.WebviewPanel;
    private _disposables: vscode.Disposable[] = [];
    private _currentLog: LogEntry;
    private _allLogs: LogEntry[] = [];
    private _currentIndex: number = -1;
    private _onNavigate: ((log: LogEntry) => void) | undefined;

    public static createOrShow(
        context: vscode.ExtensionContext,
        log: LogEntry,
        allLogs?: LogEntry[],
        onNavigate?: (log: LogEntry) => void
    ) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        // If we already have a panel, show it
        if (LogDetailPanel.currentPanel) {
            LogDetailPanel.currentPanel._panel.reveal(column);
            LogDetailPanel.currentPanel._update(log, allLogs);
            LogDetailPanel.currentPanel._onNavigate = onNavigate;
            return;
        }

        // Otherwise, create a new panel
        const panel = vscode.window.createWebviewPanel(
            'logDetail',
            'Log Details',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
            }
        );

        LogDetailPanel.currentPanel = new LogDetailPanel(panel, log, allLogs, onNavigate);
    }

    private constructor(
        panel: vscode.WebviewPanel,
        log: LogEntry,
        allLogs?: LogEntry[],
        onNavigate?: (log: LogEntry) => void
    ) {
        this._panel = panel;
        this._currentLog = log;
        this._onNavigate = onNavigate;
        this._update(log, allLogs);

        // Listen for when the panel is disposed
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

        // Handle messages from the webview
        this._panel.webview.onDidReceiveMessage(
            async (message) => {
                switch (message.command) {
                    case 'copy':
                        await vscode.env.clipboard.writeText(message.text);
                        vscode.window.showInformationMessage('Copied to clipboard!');
                        return;
                    case 'navigate':
                        this._navigateTo(message.direction);
                        return;
                    case 'bookmark':
                        vscode.commands.executeCommand('flutterLogger.toggleBookmark', this._currentLog);
                        return;
                    case 'exportSingle':
                        this._exportSingleLog();
                        return;
                    case 'openInEditor':
                        this._openInEditor();
                        return;
                }
            },
            null,
            this._disposables
        );
    }

    private _navigateTo(direction: 'prev' | 'next') {
        if (this._allLogs.length === 0) return;

        const newIndex = direction === 'prev'
            ? this._currentIndex - 1
            : this._currentIndex + 1;

        if (newIndex >= 0 && newIndex < this._allLogs.length) {
            this._currentIndex = newIndex;
            this._currentLog = this._allLogs[newIndex];
            this._updateContent();
            if (this._onNavigate) {
                this._onNavigate(this._currentLog);
            }
        }
    }

    private async _exportSingleLog() {
        const log = this._currentLog;
        const content = JSON.stringify({
            level: LogLevelNames[log.level],
            timestamp: log.timestamp instanceof Date ? log.timestamp.toISOString() : log.timestamp,
            appName: log.appName,
            tag: log.tag,
            message: log.message,
            extra: log.extra,
            stackTrace: log.stackTrace,
        }, null, 2);

        const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(`log_${Date.now()}.json`),
            filters: { JSON: ['json'] }
        });

        if (uri) {
            const fs = await import('fs');
            fs.writeFileSync(uri.fsPath, content);
            vscode.window.showInformationMessage(`Log exported to ${uri.fsPath}`);
        }
    }

    private async _openInEditor() {
        const log = this._currentLog;
        const content = JSON.stringify({
            level: LogLevelNames[log.level],
            timestamp: log.timestamp instanceof Date ? log.timestamp.toISOString() : log.timestamp,
            appName: log.appName,
            tag: log.tag,
            message: log.message,
            extra: log.extra,
            stackTrace: log.stackTrace,
        }, null, 2);

        const doc = await vscode.workspace.openTextDocument({
            content: content,
            language: 'json'
        });
        await vscode.window.showTextDocument(doc);
    }

    public dispose() {
        LogDetailPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }

    private _update(log: LogEntry, allLogs?: LogEntry[]) {
        this._currentLog = log;
        if (allLogs) {
            this._allLogs = allLogs;
            this._currentIndex = allLogs.findIndex(l =>
                l.timestamp === log.timestamp && l.message === log.message
            );
        }
        this._updateContent();
    }

    private _updateContent() {
        const log = this._currentLog;
        this._panel.title = `Log: ${log.tag || LogLevelNames[log.level]}`;
        this._panel.webview.html = this._getHtmlForWebview(log);
    }

    private _getHtmlForWebview(log: LogEntry): string {
        const levelName = LogLevelNames[log.level] || 'Unknown';
        const levelColors: Record<string, { bg: string; fg: string; glow: string }> = {
            'Debug': { bg: '#374151', fg: '#9CA3AF', glow: 'rgba(156, 163, 175, 0.3)' },
            'Info': { bg: '#1E40AF', fg: '#60A5FA', glow: 'rgba(96, 165, 250, 0.3)' },
            'Warning': { bg: '#B45309', fg: '#FBBF24', glow: 'rgba(251, 191, 36, 0.3)' },
            'Error': { bg: '#B91C1C', fg: '#F87171', glow: 'rgba(248, 113, 113, 0.3)' },
            'Fatal': { bg: '#7C3AED', fg: '#A78BFA', glow: 'rgba(167, 139, 250, 0.3)' },
        };
        const colors = levelColors[levelName] || levelColors['Debug'];

        const timestamp = log.timestamp instanceof Date
            ? log.timestamp
            : new Date(log.timestamp);

        const relativeTime = this._getRelativeTime(timestamp);
        const formattedMessage = this._formatMessage(log.message || '');

        const extraHtml = log.extra && Object.keys(log.extra).length > 0
            ? this._formatJson(log.extra)
            : null;

        const stackTraceHtml = log.stackTrace
            ? `<div class="stack-trace">${this._escapeHtml(log.stackTrace).replace(/\n/g, '<br>')}</div>`
            : null;

        const hasPrev = this._currentIndex > 0;
        const hasNext = this._currentIndex < this._allLogs.length - 1;
        const positionText = this._allLogs.length > 0
            ? `${this._currentIndex + 1} / ${this._allLogs.length}`
            : '';

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Log Details</title>
    <style>
        :root {
            --bg-primary: #0D1117;
            --bg-secondary: #161B22;
            --bg-tertiary: #21262D;
            --bg-hover: #30363D;
            --text-primary: #E6EDF3;
            --text-secondary: #8B949E;
            --text-muted: #6E7681;
            --border-color: #30363D;
            --accent-color: ${colors.fg};
            --accent-bg: ${colors.bg};
            --accent-glow: ${colors.glow};
            --success-color: #3FB950;
            --gradient-start: ${colors.bg};
            --gradient-end: ${colors.fg}33;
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
            line-height: 1.6;
            min-height: 100vh;
        }

        /* Animated gradient header */
        .header-gradient {
            background: linear-gradient(135deg, var(--gradient-start) 0%, var(--bg-secondary) 50%, var(--gradient-end) 100%);
            padding: 24px;
            border-bottom: 1px solid var(--border-color);
            position: relative;
            overflow: hidden;
        }

        .header-gradient::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: radial-gradient(ellipse at top left, var(--accent-glow) 0%, transparent 50%);
            pointer-events: none;
        }

        .header-content {
            position: relative;
            z-index: 1;
        }

        .header-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 16px;
        }

        .header-left {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .level-badge {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 8px 16px;
            border-radius: 24px;
            font-size: 13px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            background: var(--accent-bg);
            color: var(--accent-color);
            border: 1px solid var(--accent-color);
            box-shadow: 0 0 20px var(--accent-glow);
        }

        .level-icon {
            width: 16px;
            height: 16px;
        }

        .tag {
            background: var(--bg-tertiary);
            padding: 6px 14px;
            border-radius: 16px;
            font-size: 12px;
            color: var(--text-secondary);
            border: 1px solid var(--border-color);
        }

        .header-actions {
            display: flex;
            gap: 8px;
        }

        .icon-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            background: var(--bg-tertiary);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            color: var(--text-secondary);
            cursor: pointer;
            transition: all 0.2s ease;
        }

        .icon-btn:hover {
            background: var(--bg-hover);
            color: var(--accent-color);
            border-color: var(--accent-color);
        }

        .icon-btn:disabled {
            opacity: 0.3;
            cursor: not-allowed;
        }

        .icon-btn svg {
            width: 18px;
            height: 18px;
        }

        .timestamp-row {
            display: flex;
            align-items: center;
            gap: 16px;
            color: var(--text-secondary);
            font-size: 13px;
        }

        .relative-time {
            color: var(--accent-color);
            font-weight: 500;
        }

        .navigation-bar {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 16px;
            padding: 12px 24px;
            background: var(--bg-secondary);
            border-bottom: 1px solid var(--border-color);
        }

        .nav-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 8px 16px;
            background: var(--bg-tertiary);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            color: var(--text-secondary);
            font-size: 13px;
            cursor: pointer;
            transition: all 0.2s ease;
        }

        .nav-btn:hover:not(:disabled) {
            background: var(--bg-hover);
            color: var(--text-primary);
            border-color: var(--accent-color);
        }

        .nav-btn:disabled {
            opacity: 0.4;
            cursor: not-allowed;
        }

        .nav-position {
            color: var(--text-muted);
            font-size: 12px;
            font-weight: 500;
        }

        .main-content {
            padding: 24px;
            max-width: 1200px;
            margin: 0 auto;
        }

        .meta-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 12px;
            margin-bottom: 24px;
        }

        .meta-card {
            background: var(--bg-secondary);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 16px;
            transition: all 0.2s ease;
        }

        .meta-card:hover {
            border-color: var(--accent-color);
            box-shadow: 0 0 12px var(--accent-glow);
        }

        .meta-label {
            font-size: 11px;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 6px;
        }

        .meta-value {
            font-size: 14px;
            color: var(--text-primary);
            font-weight: 500;
            word-break: break-all;
        }

        .section {
            margin-bottom: 24px;
        }

        .section-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 12px;
            padding: 0 4px;
        }

        .section-title {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: var(--text-secondary);
        }

        .section-title svg {
            width: 16px;
            height: 16px;
            opacity: 0.7;
        }

        .section-actions {
            display: flex;
            gap: 8px;
        }

        .copy-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 12px;
            background: var(--bg-tertiary);
            border: 1px solid var(--border-color);
            border-radius: 6px;
            color: var(--text-secondary);
            font-size: 12px;
            cursor: pointer;
            transition: all 0.2s ease;
        }

        .copy-btn:hover {
            background: var(--accent-color);
            border-color: var(--accent-color);
            color: var(--bg-primary);
        }

        .copy-btn.copied {
            background: var(--success-color);
            border-color: var(--success-color);
            color: white;
        }

        .copy-btn svg {
            width: 14px;
            height: 14px;
        }

        .content-box {
            background: var(--bg-secondary);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            overflow: hidden;
            transition: all 0.2s ease;
        }

        .content-box:hover {
            border-color: var(--border-color);
            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3);
        }

        .content-inner {
            padding: 16px;
            overflow-x: auto;
            user-select: text;
            -webkit-user-select: text;
            cursor: text;
        }

        .message {
            white-space: pre-wrap;
            word-break: break-word;
            font-family: 'JetBrains Mono', 'Fira Code', 'Consolas', monospace;
            font-size: 13px;
            line-height: 1.7;
        }

        .json-container {
            font-family: 'JetBrains Mono', 'Fira Code', 'Consolas', monospace;
            font-size: 13px;
            line-height: 1.7;
        }

        .json-key { color: #79C0FF; }
        .json-string { color: #A5D6FF; }
        .json-number { color: #56D4DD; }
        .json-boolean { color: #FF7B72; }
        .json-null { color: #FF7B72; font-style: italic; }
        .json-bracket { color: #FFA657; }

        .stack-trace {
            font-family: 'JetBrains Mono', 'Fira Code', 'Consolas', monospace;
            font-size: 12px;
            color: #F85149;
            line-height: 1.8;
        }

        .collapsible-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 16px;
            background: var(--bg-tertiary);
            cursor: pointer;
            user-select: none;
        }

        .collapsible-header:hover {
            background: var(--bg-hover);
        }

        .collapse-icon {
            transition: transform 0.2s ease;
        }

        .collapsed .collapse-icon {
            transform: rotate(-90deg);
        }

        .collapsed .content-inner {
            display: none;
        }

        .floating-actions {
            position: fixed;
            bottom: 24px;
            right: 24px;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .floating-btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 20px;
            background: var(--accent-color);
            border: none;
            border-radius: 12px;
            color: var(--bg-primary);
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            box-shadow: 0 4px 16px var(--accent-glow);
            transition: all 0.2s ease;
        }

        .floating-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 24px var(--accent-glow);
        }

        .floating-btn svg {
            width: 18px;
            height: 18px;
        }

        .floating-btn.secondary {
            background: var(--bg-tertiary);
            color: var(--text-primary);
            border: 1px solid var(--border-color);
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
        }

        .floating-btn.secondary:hover {
            border-color: var(--accent-color);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        }

        /* Keyboard shortcuts hint */
        .shortcut-hint {
            position: fixed;
            bottom: 24px;
            left: 24px;
            padding: 8px 12px;
            background: var(--bg-secondary);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            font-size: 11px;
            color: var(--text-muted);
        }

        kbd {
            padding: 2px 6px;
            background: var(--bg-tertiary);
            border-radius: 4px;
            font-family: inherit;
            margin: 0 2px;
        }

        /* Selection highlight */
        ::selection {
            background: var(--accent-color);
            color: var(--bg-primary);
        }

        /* Scrollbar styling */
        ::-webkit-scrollbar {
            width: 8px;
            height: 8px;
        }

        ::-webkit-scrollbar-track {
            background: var(--bg-primary);
        }

        ::-webkit-scrollbar-thumb {
            background: var(--bg-hover);
            border-radius: 4px;
        }

        ::-webkit-scrollbar-thumb:hover {
            background: var(--text-muted);
        }
    </style>
</head>
<body>
    <div class="header-gradient">
        <div class="header-content">
            <div class="header-top">
                <div class="header-left">
                    <span class="level-badge">
                        ${this._getLevelIcon(log.level)}
                        ${levelName}
                    </span>
                    ${log.tag ? `<span class="tag">#${this._escapeHtml(log.tag)}</span>` : ''}
                </div>
                <div class="header-actions">
                    <button class="icon-btn" onclick="exportSingle()" title="Export this log">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                    </button>
                    <button class="icon-btn" onclick="openInEditor()" title="Open in editor">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                    </button>
                </div>
            </div>
            <div class="timestamp-row">
                <span class="relative-time">${relativeTime}</span>
                <span>|</span>
                <span>${timestamp.toLocaleString()}</span>
            </div>
        </div>
    </div>

    ${this._allLogs.length > 1 ? `
    <div class="navigation-bar">
        <button class="nav-btn" onclick="navigate('prev')" ${!hasPrev ? 'disabled' : ''}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
            </svg>
            Previous
        </button>
        <span class="nav-position">${positionText}</span>
        <button class="nav-btn" onclick="navigate('next')" ${!hasNext ? 'disabled' : ''}>
            Next
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
        </button>
    </div>
    ` : ''}

    <div class="main-content">
        <div class="meta-grid">
            <div class="meta-card">
                <div class="meta-label">App Name</div>
                <div class="meta-value">${this._escapeHtml(log.appName)}</div>
            </div>
            <div class="meta-card">
                <div class="meta-label">Level</div>
                <div class="meta-value" style="color: var(--accent-color)">${levelName}</div>
            </div>
            <div class="meta-card">
                <div class="meta-label">ISO Timestamp</div>
                <div class="meta-value">${timestamp.toISOString()}</div>
            </div>
            ${log.tag ? `
            <div class="meta-card">
                <div class="meta-label">Tag</div>
                <div class="meta-value">${this._escapeHtml(log.tag)}</div>
            </div>
            ` : ''}
        </div>

        <div class="section">
            <div class="section-header">
                <span class="section-title">
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                    </svg>
                    Message
                </span>
                <div class="section-actions">
                    <button class="copy-btn" onclick="copyText('message-content', this)">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        Copy
                    </button>
                </div>
            </div>
            <div class="content-box">
                <div class="content-inner">
                    <div class="message" id="message-content">${formattedMessage}</div>
                </div>
            </div>
        </div>

        ${extraHtml ? `
        <div class="section">
            <div class="section-header">
                <span class="section-title">
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
                    </svg>
                    Extra Data
                </span>
                <div class="section-actions">
                    <button class="copy-btn" onclick="copyText('extra-content', this)">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        Copy
                    </button>
                </div>
            </div>
            <div class="content-box" id="extra-section">
                <div class="collapsible-header" onclick="toggleCollapse('extra-section')">
                    <span>JSON Data</span>
                    <svg class="collapse-icon" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                    </svg>
                </div>
                <div class="content-inner">
                    <div class="json-container" id="extra-content">${extraHtml}</div>
                </div>
            </div>
        </div>
        ` : ''}

        ${stackTraceHtml ? `
        <div class="section">
            <div class="section-header">
                <span class="section-title">
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    Stack Trace
                </span>
                <div class="section-actions">
                    <button class="copy-btn" onclick="copyText('stacktrace-content', this)">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        Copy
                    </button>
                </div>
            </div>
            <div class="content-box" id="stacktrace-section">
                <div class="collapsible-header" onclick="toggleCollapse('stacktrace-section')">
                    <span>Stack Trace</span>
                    <svg class="collapse-icon" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                    </svg>
                </div>
                <div class="content-inner">
                    <div id="stacktrace-content">${stackTraceHtml}</div>
                </div>
            </div>
        </div>
        ` : ''}
    </div>

    <div class="floating-actions">
        <button class="floating-btn" onclick="copyAll()">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            Copy All
        </button>
    </div>

    <div class="shortcut-hint">
        <kbd>←</kbd> <kbd>→</kbd> Navigate &nbsp;|&nbsp; <kbd>Ctrl+C</kbd> Copy selection
    </div>

    <script>
        const vscode = acquireVsCodeApi();

        function copyText(elementId, btn) {
            const element = document.getElementById(elementId);
            const text = element.innerText || element.textContent;
            vscode.postMessage({ command: 'copy', text: text });

            if (btn) {
                const originalText = btn.innerHTML;
                btn.classList.add('copied');
                btn.innerHTML = '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg> Copied!';
                setTimeout(() => {
                    btn.classList.remove('copied');
                    btn.innerHTML = originalText;
                }, 2000);
            }
        }

        function copyAll() {
            const log = ${JSON.stringify({
                level: levelName,
                timestamp: timestamp.toISOString(),
                appName: log.appName,
                tag: log.tag,
                message: log.message,
                extra: log.extra,
                stackTrace: log.stackTrace,
            }, null, 2)};
            vscode.postMessage({ command: 'copy', text: JSON.stringify(log, null, 2) });
        }

        function navigate(direction) {
            vscode.postMessage({ command: 'navigate', direction: direction });
        }

        function toggleCollapse(sectionId) {
            const section = document.getElementById(sectionId);
            section.classList.toggle('collapsed');
        }

        function exportSingle() {
            vscode.postMessage({ command: 'exportSingle' });
        }

        function openInEditor() {
            vscode.postMessage({ command: 'openInEditor' });
        }

        // Keyboard navigation
        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft') {
                navigate('prev');
            } else if (e.key === 'ArrowRight') {
                navigate('next');
            }
        });
    </script>
</body>
</html>`;
    }

    private _getLevelIcon(level: LogLevel): string {
        const icons: Record<number, string> = {
            [LogLevel.Debug]: '<svg class="level-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>',
            [LogLevel.Info]: '<svg class="level-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>',
            [LogLevel.Warning]: '<svg class="level-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>',
            [LogLevel.Error]: '<svg class="level-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>',
            [LogLevel.Fatal]: '<svg class="level-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" /></svg>',
        };
        return icons[level] || icons[LogLevel.Debug];
    }

    private _getRelativeTime(date: Date): string {
        const now = new Date();
        const diff = now.getTime() - date.getTime();
        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (seconds < 60) return 'Just now';
        if (minutes < 60) return `${minutes}m ago`;
        if (hours < 24) return `${hours}h ago`;
        return `${days}d ago`;
    }

    private _escapeHtml(text: string): string {
        const map: Record<string, string> = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;',
        };
        return text.replace(/[&<>"']/g, (m) => map[m]);
    }

    private _formatMessage(message: string): string {
        const jsonRegex = /(\{[\s\S]*\}|\[[\s\S]*\])/g;
        let result = this._escapeHtml(message);

        const matches = message.match(jsonRegex);
        if (matches) {
            for (const match of matches) {
                try {
                    const parsed = JSON.parse(match);
                    const formatted = this._formatJson(parsed);
                    result = result.replace(this._escapeHtml(match), formatted);
                } catch {
                    // Not valid JSON, keep as is
                }
            }
        }

        return result;
    }

    private _formatJson(obj: unknown, indent: number = 0): string {
        const spaces = '  '.repeat(indent);

        if (obj === null) {
            return `<span class="json-null">null</span>`;
        }

        if (typeof obj === 'boolean') {
            return `<span class="json-boolean">${obj}</span>`;
        }

        if (typeof obj === 'number') {
            return `<span class="json-number">${obj}</span>`;
        }

        if (typeof obj === 'string') {
            return `<span class="json-string">"${this._escapeHtml(obj)}"</span>`;
        }

        if (Array.isArray(obj)) {
            if (obj.length === 0) {
                return `<span class="json-bracket">[]</span>`;
            }
            const items = obj.map((item) =>
                `${spaces}  ${this._formatJson(item, indent + 1)}`
            ).join(',\n');
            return `<span class="json-bracket">[</span>\n${items}\n${spaces}<span class="json-bracket">]</span>`;
        }

        if (typeof obj === 'object') {
            const entries = Object.entries(obj as Record<string, unknown>);
            if (entries.length === 0) {
                return `<span class="json-bracket">{}</span>`;
            }
            const items = entries.map(([key, value]) =>
                `${spaces}  <span class="json-key">"${this._escapeHtml(key)}"</span>: ${this._formatJson(value, indent + 1)}`
            ).join(',\n');
            return `<span class="json-bracket">{</span>\n${items}\n${spaces}<span class="json-bracket">}</span>`;
        }

        return String(obj);
    }
}
