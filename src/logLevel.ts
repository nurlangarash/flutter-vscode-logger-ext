/// Log level definitions matching Flutter package
export enum LogLevel {
    Debug = 0,
    Info = 1,
    Warning = 2,
    Error = 3,
    Fatal = 4,
}

export const LogLevelNames: Record<LogLevel, string> = {
    [LogLevel.Debug]: 'DEBUG',
    [LogLevel.Info]: 'INFO',
    [LogLevel.Warning]: 'WARNING',
    [LogLevel.Error]: 'ERROR',
    [LogLevel.Fatal]: 'FATAL',
};

export const LogLevelEmojis: Record<LogLevel, string> = {
    [LogLevel.Debug]: '🔍',
    [LogLevel.Info]: 'ℹ️',
    [LogLevel.Warning]: '⚠️',
    [LogLevel.Error]: '❌',
    [LogLevel.Fatal]: '💀',
};

export const LogLevelColors: Record<LogLevel, string> = {
    [LogLevel.Debug]: '#808080',
    [LogLevel.Info]: '#2196F3',
    [LogLevel.Warning]: '#FF9800',
    [LogLevel.Error]: '#F44336',
    [LogLevel.Fatal]: '#9C27B0',
};

export function getLogLevelFromString(level: string): LogLevel {
    switch (level.toUpperCase()) {
        case 'DEBUG': return LogLevel.Debug;
        case 'INFO': return LogLevel.Info;
        case 'WARNING': return LogLevel.Warning;
        case 'ERROR': return LogLevel.Error;
        case 'FATAL': return LogLevel.Fatal;
        default: return LogLevel.Info;
    }
}
