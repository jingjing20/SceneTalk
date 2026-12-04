import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';

enum SpeechSpeed { normal, slow }

class TtsService {
  TtsService() {
    _init();
  }

  final FlutterTts _tts = FlutterTts();
  bool _initialized = false;
  SpeechSpeed _speed = SpeechSpeed.normal;
  int _playbackSession = 0;

  SpeechSpeed get speed => _speed;

  Future<void> _init() async {
    if (_initialized) return;
    try {
      await _tts.setLanguage('en-US');
      await _tts.setVolume(1.0);
      await _tts.setPitch(1.0);
      await _tts.awaitSpeakCompletion(true);
      await _ensureIosPlaybackCategory();
      await _applyRate();
      _initialized = true;
    } catch (_) {
      // Non-fatal: individual speak calls report graceful failure if TTS is unavailable.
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

  Future<void> _applyRate() async {
    final rate = _rateForPlatform(_speed);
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

  Future<void> speak(String text) async {
    await _init();
    _playbackSession += 1;
    final session = _playbackSession;
    await _tts.stop();
    if (session != _playbackSession) return;
    await _ensureIosPlaybackCategory();
    await _applyRate();
    await _tts.speak(text);
  }

  Future<void> playSequence({
    required List<String> lines,
    required void Function(int index) onLineStart,
    required VoidCallback onFinish,
  }) async {
    await _init();
    _playbackSession += 1;
    final session = _playbackSession;
    await _tts.stop();

    try {
      for (var i = 0; i < lines.length; i++) {
        if (session != _playbackSession) return;
        onLineStart(i);
        await _applyRate();
        await _tts.speak(lines[i]);
      }
    } finally {
      if (session == _playbackSession) {
        onFinish();
      }
    }
  }

  Future<void> stop() async {
    _playbackSession += 1;
    try {
      await _tts.stop();
    } catch (_) {}
  }

  void dispose() {
    _playbackSession += 1;
    _tts.stop();
  }
}
