import 'dart:async';
import 'dart:convert';
import 'dart:io' show Directory, File, Platform;
import 'package:audioplayers/audioplayers.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:path_provider/path_provider.dart';

enum SpeechSpeed { normal, slow }

class TtsService {
  TtsService({this.dio}) {
    _initNative();
  }

  static const int _maxCachedFiles = 120;
  static const Duration _remoteTimeout = Duration(seconds: 8);
  static const Duration _maxPlaybackWait = Duration(seconds: 60);
  static final Map<String, Future<File?>> _inFlightDownloads = {};

  final Dio? dio;
  final FlutterTts _tts = FlutterTts();
  final AudioPlayer _player = AudioPlayer();

  bool _nativeInitialized = false;
  bool _playerConfigured = false;
  bool _disposed = false;
  SpeechSpeed _speed = SpeechSpeed.normal;
  int _playbackSession = 0;
  Completer<void>? _activePlayerCompleter;
  CancelToken? _activeCancelToken;

  SpeechSpeed get speed => _speed;

  String get _speedKey => _speed == SpeechSpeed.slow ? 'slow' : 'normal';

  Future<void> _initNative() async {
    if (_nativeInitialized || _disposed) return;
    try {
      await _tts.setLanguage('en-US');
      await _tts.setVolume(1.0);
      await _tts.setPitch(1.0);
      await _tts.awaitSpeakCompletion(true);
      await _ensureIosPlaybackCategory();
      await _applyRate();
      _nativeInitialized = true;
    } catch (_) {
      // Non-fatal: individual speak calls degrade gracefully if native TTS fails.
    }
  }

  Future<void> _configureAudioPlayer() async {
    if (_playerConfigured || _disposed) return;
    try {
      await _player.setReleaseMode(ReleaseMode.stop);
      if (!kIsWeb && Platform.isIOS) {
        await _player.setAudioContext(
          AudioContext(
            iOS: AudioContextIOS(
              category: AVAudioSessionCategory.playback,
            ),
          ),
        );
      }
      _playerConfigured = true;
    } catch (_) {
      // Best-effort configuration; playback fallback handles errors.
    }
  }

  Future<void> _ensureIosPlaybackCategory() async {
    if (kIsWeb || !Platform.isIOS) return;
    try {
      await _tts.setSharedInstance(true);
      await _tts.setIosAudioCategory(
        IosTextToSpeechAudioCategory.playback,
        [
          IosTextToSpeechAudioCategoryOptions.allowBluetooth,
          IosTextToSpeechAudioCategoryOptions.allowBluetoothA2DP,
          IosTextToSpeechAudioCategoryOptions.defaultToSpeaker,
        ],
        IosTextToSpeechAudioMode.spokenAudio,
      );
    } catch (_) {}
  }

  Future<void> setSpeed(SpeechSpeed speed) async {
    _speed = speed;
    await _applyRate();
  }

  Future<void> _applyRate([SpeechSpeed? speedOverride]) async {
    final rate = _rateForPlatform(speedOverride ?? _speed);
    try {
      await _tts.setSpeechRate(rate);
    } catch (_) {}
  }

  double _rateForPlatform(SpeechSpeed speed) {
    if (!kIsWeb && Platform.isIOS) {
      return speed == SpeechSpeed.slow ? 0.36 : 0.48;
    }
    return speed == SpeechSpeed.slow ? 0.38 : 0.50;
  }

  Future<void> speak(String text, {SpeechSpeed? speed}) async {
    final trimmed = text.trim();
    if (trimmed.isEmpty || _disposed) return;

    _playbackSession += 1;
    final session = _playbackSession;
    await _stopActiveOutputs();
    if (session != _playbackSession || _disposed) return;

    await _speakSingleLine(trimmed, session, speedOverride: speed);
  }

  Future<void> playSequence({
    required List<String> lines,
    required void Function(int index) onLineStart,
    required VoidCallback onFinish,
  }) async {
    if (_disposed) return;
    _playbackSession += 1;
    final session = _playbackSession;
    await _stopActiveOutputs();

    try {
      for (var i = 0; i < lines.length; i++) {
        if (session != _playbackSession || _disposed) return;
        onLineStart(i);
        if (i + 1 < lines.length) {
          unawaited(_prefetch(lines[i + 1], _speedKey));
        }
        await _speakSingleLine(lines[i].trim(), session);
      }
    } finally {
      if (session == _playbackSession && !_disposed) {
        onFinish();
      }
    }
  }

  Future<void> _speakSingleLine(
    String text,
    int session, {
    SpeechSpeed? speedOverride,
  }) async {
    if (text.isEmpty || session != _playbackSession || _disposed) return;

    final effectiveSpeed = speedOverride ?? _speed;
    final effectiveSpeedKey =
        effectiveSpeed == SpeechSpeed.slow ? 'slow' : 'normal';

    if (!kIsWeb && dio != null) {
      final cachedFile = await _getOrFetchAudioFile(
        text,
        effectiveSpeedKey,
        session,
      );
      if (session != _playbackSession || _disposed) return;
      if (cachedFile != null) {
        final played = await _playAudioFile(cachedFile, session);
        if (played || session != _playbackSession || _disposed) {
          return;
        }
      }
    }

    if (session != _playbackSession || _disposed) return;
    await _speakNative(text, session, speedOverride: effectiveSpeed);
  }

  Future<void> _speakNative(
    String text,
    int session, {
    SpeechSpeed? speedOverride,
  }) async {
    await _initNative();
    if (session != _playbackSession || _disposed) return;
    await _ensureIosPlaybackCategory();
    await _applyRate(speedOverride);
    if (session != _playbackSession || _disposed) return;
    try {
      await _tts.speak(text);
    } catch (_) {}
  }

  Future<bool> _playAudioFile(File file, int session) async {
    await _configureAudioPlayer();
    if (session != _playbackSession || _disposed) return false;

    final completer = Completer<void>();
    _activePlayerCompleter = completer;

    StreamSubscription<void>? completeSub;
    StreamSubscription<PlayerState>? stateSub;
    Timer? watchdog;

    void finish() {
      if (!completer.isCompleted) {
        completer.complete();
      }
    }

    try {
      completeSub = _player.onPlayerComplete.listen((_) => finish());
      stateSub = _player.onPlayerStateChanged.listen((state) {
        if (state == PlayerState.stopped || state == PlayerState.completed) {
          finish();
        }
      });
      watchdog = Timer(_maxPlaybackWait, finish);

      await _player.play(DeviceFileSource(file.path));
      await completer.future;
      return true;
    } catch (_) {
      finish();
      return false;
    } finally {
      watchdog?.cancel();
      await completeSub?.cancel();
      await stateSub?.cancel();
      if (identical(_activePlayerCompleter, completer)) {
        _activePlayerCompleter = null;
      }
    }
  }

  Future<void> _prefetch(String rawText, String speedKey) async {
    final text = rawText.trim();
    if (text.isEmpty || kIsWeb || dio == null || _disposed) return;
    try {
      await _getOrFetchAudioFile(text, speedKey, null);
    } catch (_) {}
  }

  Future<File?> _getOrFetchAudioFile(
    String text,
    String speedKey,
    int? session,
  ) async {
    final client = dio;
    if (client == null || text.length > 500) return null;

    final cacheKey = _buildCacheKey(text, speedKey);
    final cacheDir = await _getCacheDirectory();
    if (cacheDir == null) return null;

    final targetFile = File('${cacheDir.path}/$cacheKey.mp3');
    if (await targetFile.exists() && await targetFile.length() > 0) {
      return targetFile;
    }

    final existingDownload = _inFlightDownloads[cacheKey];
    if (existingDownload != null) {
      return existingDownload;
    }

    final cancelToken = session != null ? CancelToken() : null;
    if (cancelToken != null) {
      _activeCancelToken = cancelToken;
    }

    final future = _downloadAndCache(
      dio: client,
      text: text,
      speedKey: speedKey,
      cacheDir: cacheDir,
      targetFile: targetFile,
      cancelToken: cancelToken,
    );
    _inFlightDownloads[cacheKey] = future;

    try {
      return await future;
    } finally {
      if (identical(_inFlightDownloads[cacheKey], future)) {
        _inFlightDownloads.remove(cacheKey);
      }
      if (identical(_activeCancelToken, cancelToken)) {
        _activeCancelToken = null;
      }
    }
  }

  Future<File?> _downloadAndCache({
    required Dio dio,
    required String text,
    required String speedKey,
    required Directory cacheDir,
    required File targetFile,
    CancelToken? cancelToken,
  }) async {
    try {
      final response = await dio.post<List<int>>(
        '/speech/synthesize',
        data: {
          'text': text,
          'speed': speedKey,
        },
        cancelToken: cancelToken,
        options: Options(
          responseType: ResponseType.bytes,
          sendTimeout: _remoteTimeout,
          receiveTimeout: _remoteTimeout,
        ),
      );

      final bytes = response.data;
      if (response.statusCode != 200 || bytes == null || bytes.isEmpty) {
        return null;
      }

      final tmpFile = File(
        '${targetFile.path}.${DateTime.now().microsecondsSinceEpoch}.tmp',
      );
      await tmpFile.writeAsBytes(bytes, flush: true);
      await tmpFile.rename(targetFile.path);
      unawaited(_evictCacheIfNeeded(cacheDir));
      return targetFile;
    } catch (_) {
      return null;
    }
  }

  Future<Directory?> _getCacheDirectory() async {
    try {
      final tempDir = await getTemporaryDirectory();
      final cacheDir = Directory('${tempDir.path}/scenetalk_tts_cache');
      if (!await cacheDir.exists()) {
        await cacheDir.create(recursive: true);
      }
      return cacheDir;
    } catch (_) {
      return null;
    }
  }

  Future<void> _evictCacheIfNeeded(Directory cacheDir) async {
    try {
      final files = cacheDir
          .listSync()
          .whereType<File>()
          .where((f) => f.path.endsWith('.mp3'))
          .toList();
      if (files.length <= _maxCachedFiles) return;

      files.sort(
        (a, b) => a.statSync().modified.compareTo(b.statSync().modified),
      );
      final toDelete = files.length - _maxCachedFiles;
      for (var i = 0; i < toDelete; i++) {
        await files[i].delete().catchError((_) => files[i]);
      }
    } catch (_) {}
  }

  String _buildCacheKey(String text, String speedKey) {
    final bytes = utf8.encode('$speedKey|$text');
    var h1 = 0x811c9dc5;
    var h2 = 0x01000193;
    for (final b in bytes) {
      h1 ^= b;
      h1 = (h1 * 0x01000193) & 0xffffffff;
      h2 ^= (b + 31) & 0xff;
      h2 = (h2 * 0x27d4eb2d) & 0xffffffff;
    }
    final hex1 = h1.toRadixString(16).padLeft(8, '0');
    final hex2 = h2.toRadixString(16).padLeft(8, '0');
    return '${speedKey}_$hex1${hex2}_${bytes.length}';
  }

  Future<void> _stopActiveOutputs() async {
    _activeCancelToken?.cancel('interrupted');
    _activeCancelToken = null;
    final pending = _activePlayerCompleter;
    if (pending != null && !pending.isCompleted) {
      pending.complete();
    }
    try {
      await _player.stop();
    } catch (_) {}
    try {
      await _tts.stop();
    } catch (_) {}
  }

  Future<void> stop() async {
    _playbackSession += 1;
    await _stopActiveOutputs();
  }

  void dispose() {
    _disposed = true;
    _playbackSession += 1;
    _activeCancelToken?.cancel('disposed');
    _activeCancelToken = null;
    final pending = _activePlayerCompleter;
    if (pending != null && !pending.isCompleted) {
      pending.complete();
    }
    unawaited(_player.dispose());
    unawaited(_tts.stop());
  }
}
