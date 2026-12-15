import '../learning/learning_models.dart';

String masteryStateLabel(String state) => switch (state) {
  'unseen' => '未接触',
  'exposed' => '已接触',
  'assisted' => '辅助通过',
  'independent' => '独立掌握',
  'retained' => '长期巩固',
  _ => state,
};

String reviewPriorityLabel(String reason) => switch (reason) {
  'recent_error' => '近期出错',
  'needs_independent' => '待无提示验证',
  'scheduled_due' => '到期复验',
  'first_recall' => '首次盲测',
  'mastered' => '可提前复验',
  _ => '待复习',
};

String lessonSectionLabel(String section) => switch (section) {
  'expressions' => '核心表达',
  'listening' => '听懂对方',
  'dialogue' => '情景对话',
  'overview' => '课程概览',
  _ => '学习内容',
};

String? formatScheduledIntervalLabel(int? hours) {
  if (hours == null) return null;
  if (hours <= 0) return '已加入待复习';
  if (hours < 24) return '$hours 小时后重练';
  final days = (hours / 24).round();
  return '下次复习：$days 天后';
}

class DailyProgressSummaryData {
  const DailyProgressSummaryData({
    required this.dailyReviewLimit,
    required this.completedReviewCountToday,
    required this.remainingReviewCountToday,
    required this.dailyReviewGoalMet,
    required this.streakDays,
  });

  final int dailyReviewLimit;
  final int completedReviewCountToday;
  final int remainingReviewCountToday;
  final bool dailyReviewGoalMet;
  final int streakDays;

  double get progressRatio {
    if (dailyReviewLimit <= 0) return 1;
    final ratio = completedReviewCountToday / dailyReviewLimit;
    if (ratio < 0) return 0;
    if (ratio > 1) return 1;
    return ratio;
  }

  factory DailyProgressSummaryData.fromJson(Map<String, dynamic> json) {
    return DailyProgressSummaryData(
      dailyReviewLimit: (json['dailyReviewLimit'] as num?)?.toInt() ?? 15,
      completedReviewCountToday:
          (json['completedReviewCountToday'] as num?)?.toInt() ?? 0,
      remainingReviewCountToday:
          (json['remainingReviewCountToday'] as num?)?.toInt() ?? 0,
      dailyReviewGoalMet: json['dailyReviewGoalMet'] == true,
      streakDays: (json['streakDays'] as num?)?.toInt() ?? 0,
    );
  }
}

class ContinueLessonData {
  const ContinueLessonData({
    required this.scenarioId,
    required this.scenarioTitle,
    required this.lessonId,
    required this.lessonTitle,
    required this.lastSection,
    required this.progressStatus,
    required this.lessonOrder,
    required this.totalLessons,
  });

  final String scenarioId;
  final String scenarioTitle;
  final String lessonId;
  final String lessonTitle;
  final String lastSection;
  final String progressStatus;
  final int lessonOrder;
  final int totalLessons;

  bool get isInProgress => progressStatus == 'in_progress';

  factory ContinueLessonData.fromJson(Map<String, dynamic> json) {
    return ContinueLessonData(
      scenarioId: json['scenarioId']?.toString() ?? '',
      scenarioTitle: json['scenarioTitle']?.toString() ?? '',
      lessonId: json['lessonId']?.toString() ?? '',
      lessonTitle: json['lessonTitle']?.toString() ?? '',
      lastSection: json['lastSection']?.toString() ?? 'expressions',
      progressStatus: json['progressStatus']?.toString() ?? 'not_started',
      lessonOrder: (json['lessonOrder'] as num?)?.toInt() ?? 1,
      totalLessons: (json['totalLessons'] as num?)?.toInt() ?? 1,
    );
  }
}

class DailyReviewPlanData {
  const DailyReviewPlanData({
    required this.dailyLimit,
    required this.completedTodayCount,
    required this.remainingLimit,
    required this.totalDueCount,
    required this.goalMet,
    required this.sessionItemIds,
  });

  final int dailyLimit;
  final int completedTodayCount;
  final int remainingLimit;
  final int totalDueCount;
  final bool goalMet;
  final List<String> sessionItemIds;

  double get progressRatio {
    if (dailyLimit <= 0) return 1;
    final ratio = completedTodayCount / dailyLimit;
    if (ratio < 0) return 0;
    if (ratio > 1) return 1;
    return ratio;
  }

  factory DailyReviewPlanData.fromJson(Map<String, dynamic> json) {
    final rawIds = json['sessionItemIds'] as List<dynamic>? ?? const [];
    return DailyReviewPlanData(
      dailyLimit: (json['dailyLimit'] as num?)?.toInt() ?? 15,
      completedTodayCount: (json['completedTodayCount'] as num?)?.toInt() ?? 0,
      remainingLimit: (json['remainingLimit'] as num?)?.toInt() ?? 0,
      totalDueCount: (json['totalDueCount'] as num?)?.toInt() ?? 0,
      goalMet: json['goalMet'] == true,
      sessionItemIds: rawIds.map((e) => e.toString()).toList(),
    );
  }
}

class ReviewSummaryPreviewItem {
  const ReviewSummaryPreviewItem({
    required this.knowledgeItemId,
    this.kind = 'expression',
    required this.expression,
    required this.meaningZh,
    required this.masteryState,
    required this.priorityReason,
  });

  final String knowledgeItemId;
  final String kind;
  final String expression;
  final String meaningZh;
  final String masteryState;
  final String priorityReason;

  bool get isListeningIntent => kind == 'listening_intent';

  factory ReviewSummaryPreviewItem.fromJson(Map<String, dynamic> json) {
    return ReviewSummaryPreviewItem(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      kind: json['kind']?.toString() ?? 'expression',
      expression: json['expression']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      masteryState: json['masteryState']?.toString() ?? 'exposed',
      priorityReason: json['priorityReason']?.toString() ?? 'scheduled_due',
    );
  }
}

class ReviewSummaryData {
  const ReviewSummaryData({
    required this.dueCount,
    required this.recentErrorCount,
    required this.assistedCount,
    required this.independentCount,
    required this.retainedCount,
    required this.totalKnowledgeCount,
    required this.topDueItems,
    required this.dueLabels,
    required this.dailyProgress,
    this.continueLesson,
  });

  final int dueCount;
  final int recentErrorCount;
  final int assistedCount;
  final int independentCount;
  final int retainedCount;
  final int totalKnowledgeCount;
  final List<ReviewSummaryPreviewItem> topDueItems;
  final List<String> dueLabels;
  final DailyProgressSummaryData dailyProgress;
  final ContinueLessonData? continueLesson;

  int get masteredCount => independentCount + retainedCount;

  factory ReviewSummaryData.fromJson(Map<String, dynamic> json) {
    final rawTop = json['topDueItems'] as List<dynamic>? ?? const [];
    final rawProgress = json['dailyProgress'];
    final rawContinue = json['continueLesson'];
    final counts = json['dueBreakdown'] as Map<String, dynamic>? ?? {};
    const labels = {
      'recentErrorCount': '近期出错',
      'needsIndependentCount': '待独立验证',
      'scheduledDueCount': '到期复验',
      'firstRecallCount': '首次盲测',
    };
    return ReviewSummaryData(
      dueLabels: [
        for (final entry in labels.entries)
          if ((counts[entry.key] as num? ?? 0) > 0)
            '${entry.value} ${counts[entry.key]} 条',
      ],
      dueCount: (json['dueCount'] as num?)?.toInt() ?? 0,
      recentErrorCount: (json['recentErrorCount'] as num?)?.toInt() ?? 0,
      assistedCount: (json['assistedCount'] as num?)?.toInt() ?? 0,
      independentCount: (json['independentCount'] as num?)?.toInt() ?? 0,
      retainedCount: (json['retainedCount'] as num?)?.toInt() ?? 0,
      totalKnowledgeCount: (json['totalKnowledgeCount'] as num?)?.toInt() ?? 0,
      topDueItems: rawTop
          .whereType<Map<String, dynamic>>()
          .map(ReviewSummaryPreviewItem.fromJson)
          .toList(),
      dailyProgress: rawProgress is Map<String, dynamic>
          ? DailyProgressSummaryData.fromJson(rawProgress)
          : const DailyProgressSummaryData(
              dailyReviewLimit: 15,
              completedReviewCountToday: 0,
              remainingReviewCountToday: 15,
              dailyReviewGoalMet: true,
              streakDays: 0,
            ),
      continueLesson: rawContinue is Map<String, dynamic>
          ? ContinueLessonData.fromJson(rawContinue)
          : null,
    );
  }
}

class ReviewLatestErrorData {
  const ReviewLatestErrorData({
    required this.category,
    required this.wrongText,
    required this.correctedText,
    required this.reasonZh,
  });

  String get categoryLabel => _errorLabel(category);
  final String category;
  final String wrongText;
  final String correctedText;
  final String reasonZh;

  factory ReviewLatestErrorData.fromJson(Map<String, dynamic> json) {
    return ReviewLatestErrorData(
      category: json['category']?.toString() ?? 'grammar',
      wrongText: json['wrongText']?.toString() ?? '',
      correctedText: json['correctedText']?.toString() ?? '',
      reasonZh: json['reasonZh']?.toString() ?? '',
    );
  }
}

class ReviewQueueItemData {
  const ReviewQueueItemData({
    required this.knowledgeItemId,
    this.kind = 'expression',
    required this.expression,
    required this.meaningZh,
    required this.usageSlot,
    required this.usageNote,
    required this.masteryState,
    required this.priorityReason,
    required this.sourceLessonTitle,
    required this.latestError,
    required this.lastReviewedAt,
    required this.nextReviewAt,
  });

  final String knowledgeItemId;
  final String kind;
  final String expression;
  final String meaningZh;
  final String usageSlot;
  final String usageNote;
  final String masteryState;
  final String priorityReason;
  final String? sourceLessonTitle;
  final ReviewLatestErrorData? latestError;
  final String? lastReviewedAt;
  final String? nextReviewAt;

  bool get isListeningIntent => kind == 'listening_intent';

  factory ReviewQueueItemData.fromJson(Map<String, dynamic> json) {
    final rawError = json['latestError'];
    return ReviewQueueItemData(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      kind: json['kind']?.toString() ?? 'expression',
      expression: json['expression']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      usageSlot: json['usageSlot']?.toString() ?? 'sentence',
      usageNote: json['usageNote']?.toString() ?? '',
      masteryState: json['masteryState']?.toString() ?? 'exposed',
      priorityReason: json['priorityReason']?.toString() ?? 'scheduled_due',
      sourceLessonTitle: json['sourceLessonTitle']?.toString(),
      latestError: rawError is Map<String, dynamic>
          ? ReviewLatestErrorData.fromJson(rawError)
          : null,
      lastReviewedAt: json['lastReviewedAt']?.toString(),
      nextReviewAt: json['nextReviewAt']?.toString(),
    );
  }
}

class ReviewQueueStats {
  const ReviewQueueStats({
    required this.dueCount,
    required this.assistedCount,
    required this.independentCount,
    required this.retainedCount,
  });

  final int dueCount;
  final int assistedCount;
  final int independentCount;
  final int retainedCount;

  factory ReviewQueueStats.fromJson(Map<String, dynamic> json) {
    return ReviewQueueStats(
      dueCount: (json['dueCount'] as num?)?.toInt() ?? 0,
      assistedCount: (json['assistedCount'] as num?)?.toInt() ?? 0,
      independentCount: (json['independentCount'] as num?)?.toInt() ?? 0,
      retainedCount: (json['retainedCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class ReviewQueueData {
  const ReviewQueueData({
    required this.stats,
    required this.dailyPlan,
    required this.dueItems,
    required this.masteredItems,
  });

  final ReviewQueueStats stats;
  final DailyReviewPlanData dailyPlan;
  final List<ReviewQueueItemData> dueItems;
  final List<ReviewQueueItemData> masteredItems;

  factory ReviewQueueData.fromJson(Map<String, dynamic> json) {
    final rawDue = json['dueItems'] as List<dynamic>? ?? const [];
    final rawMastered = json['masteredItems'] as List<dynamic>? ?? const [];
    final rawPlan = json['dailyPlan'];
    return ReviewQueueData(
      stats: ReviewQueueStats.fromJson(
        json['stats'] as Map<String, dynamic>? ?? const <String, dynamic>{},
      ),
      dailyPlan: rawPlan is Map<String, dynamic>
          ? DailyReviewPlanData.fromJson(rawPlan)
          : const DailyReviewPlanData(
              dailyLimit: 15,
              completedTodayCount: 0,
              remainingLimit: 15,
              totalDueCount: 0,
              goalMet: true,
              sessionItemIds: [],
            ),
      dueItems: rawDue
          .whereType<Map<String, dynamic>>()
          .map(ReviewQueueItemData.fromJson)
          .toList(),
      masteredItems: rawMastered
          .whereType<Map<String, dynamic>>()
          .map(ReviewQueueItemData.fromJson)
          .toList(),
    );
  }
}

class ReviewPromptData {
  const ReviewPromptData({
    required this.knowledgeItemId,
    required this.expression,
    required this.meaningZh,
    required this.masteryState,
    required this.itemType,
    required this.promptZh,
    required this.partnerLineEn,
    required this.hintKeywords,
    required this.hintPattern,
    required this.referenceAnswerEn,
    this.variantId,
    this.variantText,
    this.options = const [],
  });

  final String knowledgeItemId;
  final String expression;
  final String meaningZh;
  final String masteryState;
  final String itemType;
  final String promptZh;
  final String? partnerLineEn;
  final List<String> hintKeywords;
  final String hintPattern;
  final String referenceAnswerEn;
  final String? variantId;
  final String? variantText;
  final List<ListeningOptionItem> options;

  bool get isListening => itemType == 'listening_response';
  bool get isListeningComprehension => itemType == 'listening_comprehension';

  factory ReviewPromptData.fromJson(Map<String, dynamic> json) {
    final rawKeywords = json['hintKeywords'] as List<dynamic>? ?? const [];
    final rawOptions = json['options'] as List<dynamic>? ?? const [];
    return ReviewPromptData(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      expression: json['expression']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      masteryState: json['masteryState']?.toString() ?? 'exposed',
      itemType: json['itemType']?.toString() ?? 'speaking_recall',
      promptZh: json['promptZh']?.toString() ?? '',
      partnerLineEn: json['partnerLineEn']?.toString(),
      hintKeywords: rawKeywords.map((e) => e.toString()).toList(),
      hintPattern: json['hintPattern']?.toString() ?? '',
      referenceAnswerEn: json['referenceAnswerEn']?.toString() ?? '',
      variantId: json['variantId']?.toString(),
      variantText: json['variantText']?.toString(),
      options: rawOptions
          .whereType<Map<String, dynamic>>()
          .map(ListeningOptionItem.fromJson)
          .toList(),
    );
  }
}

class ReviewCorrectionData {
  const ReviewCorrectionData({
    required this.category,
    required this.originalSegment,
    required this.suggestedSegment,
    required this.reasonZh,
  });

  final String category;
  final String originalSegment;
  final String suggestedSegment;
  final String reasonZh;

  String get categoryLabel => _errorLabel(category);

  factory ReviewCorrectionData.fromJson(Map<String, dynamic> json) {
    return ReviewCorrectionData(
      category: json['category']?.toString() ?? 'grammar',
      originalSegment: json['originalSegment']?.toString() ?? '',
      suggestedSegment: json['suggestedSegment']?.toString() ?? '',
      reasonZh: json['reasonZh']?.toString() ?? '',
    );
  }
}

class ReviewAttemptData {
  const ReviewAttemptData({
    required this.reviewMode,
    required this.targetVerificationStatus,
    required this.targetExpression,
    required this.evidenceId,
    required this.outcome,
    required this.assistanceLevel,
    required this.userAnswer,
    required this.overallFeedback,
    required this.naturalRewrite,
    required this.corrections,
    required this.previousMasteryState,
    required this.newMasteryState,
    required this.nextReviewAt,
    this.scheduledIntervalHours,
    required this.createdAt,
    this.correctOptionId,
    this.meaningZh,
    this.usageNote,
    this.variants = const [],
    this.suggestedResponses = const [],
  });

  final String evidenceId;
  final String outcome;
  final String assistanceLevel;
  final String userAnswer;
  final String overallFeedback;
  final String naturalRewrite;
  final List<ReviewCorrectionData> corrections;
  final String previousMasteryState;
  final String newMasteryState;
  final String? nextReviewAt;
  final String? reviewMode;
  final String? targetVerificationStatus;
  final String targetExpression;
  final int? scheduledIntervalHours;

  String? get intervalLabel {
    if (reviewMode == 'drill') {
      if (nextReviewAt == null) return null;
      final date = DateTime.tryParse(nextReviewAt!)?.toLocal();
      if (date == null) return null;
      if (!date.isAfter(DateTime.now())) return '正式盲测已到期';
      return '下次盲测 ${date.month}月${date.day}日 ${date.hour}:${date.minute.toString().padLeft(2, '0')}';
    }
    return formatScheduledIntervalLabel(scheduledIntervalHours);
  }

  final String createdAt;
  final String? correctOptionId;
  final String? meaningZh;
  final String? usageNote;
  final List<ListeningVariantItem> variants;
  final List<ListeningSuggestedResponseItem> suggestedResponses;

  factory ReviewAttemptData.fromJson(Map<String, dynamic> json) {
    final rawCorrections = json['corrections'] as List<dynamic>? ?? const [];
    final rawVariants = json['variants'] as List<dynamic>? ?? const [];
    final rawResponses =
        json['suggestedResponses'] as List<dynamic>? ?? const [];
    return ReviewAttemptData(
      reviewMode: json['reviewMode']?.toString(),
      targetVerificationStatus: json['targetVerificationStatus']?.toString(),
      targetExpression: json['targetExpression']?.toString() ?? '',
      evidenceId: json['evidenceId']?.toString() ?? '',
      outcome: json['outcome']?.toString() ?? 'partial',
      assistanceLevel: json['assistanceLevel']?.toString() ?? 'none',
      userAnswer: json['userAnswer']?.toString() ?? '',
      overallFeedback: json['overallFeedback']?.toString() ?? '',
      naturalRewrite: json['naturalRewrite']?.toString() ?? '',
      corrections: rawCorrections
          .whereType<Map<String, dynamic>>()
          .map(ReviewCorrectionData.fromJson)
          .toList(),
      previousMasteryState:
          json['previousMasteryState']?.toString() ?? 'exposed',
      newMasteryState: json['newMasteryState']?.toString() ?? 'exposed',
      nextReviewAt: json['nextReviewAt']?.toString(),
      scheduledIntervalHours: (json['scheduledIntervalHours'] as num?)?.toInt(),
      createdAt: json['createdAt']?.toString() ?? '',
      correctOptionId: json['correctOptionId']?.toString(),
      meaningZh: json['meaningZh']?.toString(),
      usageNote: json['usageNote']?.toString(),
      variants: rawVariants
          .whereType<Map<String, dynamic>>()
          .map(ListeningVariantItem.fromJson)
          .toList(),
      suggestedResponses: rawResponses
          .whereType<Map<String, dynamic>>()
          .map(ListeningSuggestedResponseItem.fromJson)
          .toList(),
    );
  }
}

String _errorLabel(String category) => switch (category) {
  'grammar' => '语法',
  'word_choice' => '用词',
  'chinglish' => '中式表达',
  'missing_info' => '遗漏信息',
  'tone' => '语气自然度',
  _ => '改进点',
};
