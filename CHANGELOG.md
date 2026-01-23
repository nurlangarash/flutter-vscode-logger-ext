# Changelog

## [1.1.0] - 2025-01-23

### Added

#### Modern Log Detail Panel
- Completely redesigned detail panel with modern dark theme
- Gradient header with level-based color accents
- Relative time display ("Just now", "2m ago", "1h ago")
- Collapsible sections for Extra Data and Stack Trace
- Keyboard navigation between logs (Left/Right arrow keys)
- Log position indicator (e.g., "3 / 25")
- Export single log to JSON file
- Open log in VS Code editor as JSON document
- Keyboard shortcuts hint at bottom of panel
- Animated copy button with "Copied!" feedback

#### Statistics Panel
- New statistics dashboard with visual charts
- Log level distribution with colored bar chart
- Activity by hour visualization
- Top tags ranking
- Apps breakdown
- Quick stats: Error rate, With Stack Trace, With Extra Data, Unique Tags

#### Enhanced Export Options
- Export to JSON (structured format)
- Export to Text (human-readable)
- Export to CSV (for spreadsheets)
- Export to Markdown (formatted document)

#### Context Menu Actions
- Right-click on log items for quick actions
- Copy Log (JSON) - copies full log as JSON
- Copy Message - copies just the message text
- Show Log Details - opens detail panel

#### New Commands
- Show Statistics (`flutterLogger.showStats`)
- Filter by Tag (`flutterLogger.filterByTag`)
- Show Errors Only (`flutterLogger.showErrorsOnly`)
- Show Warnings and Above (`flutterLogger.showWarningsAndAbove`)
- Reset All Filters (`flutterLogger.resetFilters`)

#### New Settings
- `compactMode` - Truncate long messages in tree view
- `timestampFormat` - Choose between "time", "datetime", or "relative"

### Improved

- Tree view items now show markdown tooltips with full log info
- Better filter messaging when no logs match
- Navigation bar in detail panel to browse through logs
- All text in detail panel is now fully selectable
- Enhanced JSON syntax highlighting with better colors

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
