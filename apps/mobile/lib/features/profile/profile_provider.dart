import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';

class UserProfileData {
  const UserProfileData({
    required this.selfAssessedLevel,
    this.learningGoal,
    this.dailyReviewLimit = 15,
  });

  final String selfAssessedLevel;
  final String? learningGoal;
  final int dailyReviewLimit;

  factory UserProfileData.fromJson(Map<String, dynamic> json) {
    return UserProfileData(
      selfAssessedLevel: json['selfAssessedLevel']?.toString() ?? 'beginner',
      learningGoal: json['learningGoal']?.toString(),
      dailyReviewLimit: (json['dailyReviewLimit'] as num?)?.toInt() ?? 15,
    );
  }

  String get levelLabel {
    switch (selfAssessedLevel) {
      case 'elementary':
        return '基础入门';
      case 'intermediate':
        return '日常进阶';
      case 'advanced':
        return '流利提升';
      case 'beginner':
      default:
        return '零基础 / 初级';
    }
  }
}

class ProfileController extends AsyncNotifier<UserProfileData> {
  @override
  Future<UserProfileData> build() async {
    final dio = ref.read(dioProvider);
    final response = await dio.get<Map<String, dynamic>>('/profile');
    return UserProfileData.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  Future<void> updateProfile({
    required String selfAssessedLevel,
    String? learningGoal,
    int? dailyReviewLimit,
  }) async {
    final dio = ref.read(dioProvider);
    try {
      final response = await dio.patch<Map<String, dynamic>>(
        '/profile',
        data: {
          'selfAssessedLevel': selfAssessedLevel,
          'learningGoal': learningGoal?.trim().isEmpty == true
              ? null
              : learningGoal?.trim(),
          'dailyReviewLimit': ?dailyReviewLimit,
        },
      );
      state = AsyncData(
        UserProfileData.fromJson(response.data ?? const <String, dynamic>{}),
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final profileProvider =
    AsyncNotifierProvider<ProfileController, UserProfileData>(
  ProfileController.new,
);
