import { LogLevel, getLogLevelFromString } from './logLevel';

export interface LogEntry {
    message: string;
    level: LogLevel;
    levelName: string;
    color: string;
    emoji: string;
    timestamp: Date;
    tag?: string;
    stackTrace?: string;
    extra?: Record<string, unknown>;
    appName: string;
}

export interface RawLogMessage {
    type: 'log' | 'appInfo' | 'clear';
    message?: string;
    level?: string;
    levelPriority?: number;
    color?: string;
    emoji?: string;
    timestamp?: string;
    tag?: string;
    stackTrace?: string;
    extra?: Record<string, unknown>;
    appName?: string;
    platform?: string;
}

export function parseLogEntry(raw: RawLogMessage): LogEntry | null {
    if (raw.type !== 'log' || !raw.message) {
        return null;
    }

    return {
        message: raw.message,
        level: raw.levelPriority ?? getLogLevelFromString(raw.level || 'info'),
        levelName: raw.level || 'INFO',
        color: raw.color || '#FFFFFF',
        emoji: raw.emoji || 'ℹ️',
        timestamp: raw.timestamp ? new Date(raw.timestamp) : new Date(),
        tag: raw.tag,
        stackTrace: raw.stackTrace,
        extra: raw.extra,
        appName: raw.appName || 'Unknown App',
    };
}
