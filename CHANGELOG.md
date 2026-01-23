# Changelog

## [1.0.2] - 2025-01-23

### Fixed

- Fixed duplicate start/stop buttons appearing simultaneously
- Improved extension activation with proper async handling
- Better state management for server running context

### Improved

- Log listener now properly handles debug session events
- More reliable log parsing from Flutter debug output

## [1.0.1] - 2025-01-23

### Fixed

- Fixed duplicate toolbar buttons in view title
- Improved menu button ordering

### Added

- Extra metadata now displayed as formatted JSON when log is expanded
- Logs with extra data are now expandable to show formatted JSON

## [1.0.0] - 2025-01-22

### Added

- Initial release
- Real-time log viewing from Flutter debug sessions
- Color-coded log levels (debug, info, warning, error, fatal)
- Search and filter capabilities
- Export logs to JSON or text files
- Tag support for log categorization
- Expandable stack traces for error logs
- Auto-start listening option
- Configurable maximum log count
