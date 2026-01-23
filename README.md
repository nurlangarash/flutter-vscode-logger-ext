# Flutter VSCode Logger

A VS Code extension for viewing Flutter application logs in real-time.

## Features

- Real-time log viewing from Flutter debug sessions
- Color-coded log levels (debug, info, warning, error, fatal)
- Search and filter capabilities
- Export logs to JSON or text files
- Tag support for log categorization
- Expandable stack traces for error logs
- Extra metadata displayed as formatted JSON
- No network configuration required

## Installation

### From VS Code Marketplace

Search for "Flutter VSCode Logger" in VS Code Extensions or install directly:

**[Flutter VSCode Logger](https://marketplace.visualstudio.com/items?itemName=nurlangarash.flutter-vscode-logger-ext)**

### From VSIX

```bash
code --install-extension flutter-vscode-logger-ext-1.0.1.vsix
```

## Flutter Package

This extension works with the companion Flutter package:

**[flutter_vscode_logger on pub.dev](https://pub.dev/packages/flutter_vscode_logger)**

GitHub: [flutter-vscode-logger](https://github.com/nurlangarash/flutter-vscode-logger)

### Setup in Flutter App

1. Add the package to your Flutter project:

```yaml
dependencies:
  flutter_vscode_logger: ^1.0.1
```

2. Initialize in your app:

```dart
import 'package:flutter_vscode_logger/flutter_vscode_logger.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();

  VscodeLogger.instance.init(
    appName: 'My App',
    minLevel: LogLevel.debug,
  );

  runApp(MyApp());
}
```

3. Use the logger:

```dart
logger.debug('Debug message');
logger.info('Info message');
logger.warning('Warning message');
logger.error('Error message', error: e, stackTrace: stackTrace);
logger.fatal('Fatal error');

// With extra metadata (shown as formatted JSON)
logger.info('Purchase completed', extra: {'orderId': '123', 'amount': 99.99});
```

## Usage

1. Open your Flutter project in VS Code
2. Run your app in debug mode (F5)
3. Open the Flutter Logger panel from the Activity Bar
4. Logs appear automatically as your app runs
5. Click on log entries with extra data to see formatted JSON

## Commands

| Command | Description |
|---------|-------------|
| Flutter Logger: Start Listening | Start capturing logs |
| Flutter Logger: Stop Listening | Stop capturing logs |
| Flutter Logger: Clear Logs | Clear all logs |
| Flutter Logger: Filter by Level | Filter logs by minimum level |
| Flutter Logger: Search Logs | Search in log messages |
| Flutter Logger: Export Logs | Export logs to file |

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `flutterLogger.maxLogs` | 5000 | Maximum logs to keep in memory |
| `flutterLogger.autoStart` | true | Auto-start listening when VS Code opens |
| `flutterLogger.showTimestamp` | true | Show timestamp in log entries |
| `flutterLogger.colorize` | true | Color-code log entries by level |

## How It Works

The extension listens to the VS Code debug adapter and captures log output from Flutter apps. The Flutter package outputs structured JSON logs using `dart:developer`, which the extension parses and displays in a tree view.

No network ports or WebSocket connections are needed - logs are captured directly from the debug session.

## Development

```bash
git clone https://github.com/nurlangarash/flutter-vscode-logger-ext
cd flutter-vscode-logger-ext
npm install
npm run compile
npm run watch  # for development
npm run package  # to create VSIX
```

## License

MIT
