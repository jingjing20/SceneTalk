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
  'mastered' => '可提前复验',
  _ => '待复习',
};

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
  });

  final int dueCount;
  final int recentErrorCount;
  final int assistedCount;
  final int independentCount;
  final int retainedCount;
  final int totalKnowledgeCount;
  final List<ReviewSummaryPreviewItem> topDueItems;

  int get masteredCount => independentCount + retainedCount;

  factory ReviewSummaryData.fromJson(Map<String, dynamic> json) {
    final rawTop = json['topDueItems'] as List<dynamic>? ?? const [];
    return ReviewSummaryData(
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
    required this.dueItems,
    required this.masteredItems,
  });

  final ReviewQueueStats stats;
  final List<ReviewQueueItemData> dueItems;
  final List<ReviewQueueItemData> masteredItems;

  factory ReviewQueueData.fromJson(Map<String, dynamic> json) {
    final rawDue = json['dueItems'] as List<dynamic>? ?? const [];
    final rawMastered = json['masteredItems'] as List<dynamic>? ?? const [];
    return ReviewQueueData(
      stats: ReviewQueueStats.fromJson(
        json['stats'] as Map<String, dynamic>? ?? const <String, dynamic>{},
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

  String get categoryLabel => switch (category) {
    'grammar' => '语法',
    'word_choice' => '用词',
    'chinglish' => '中式表达',
    'missing_info' => '遗漏信息',
    'tone' => '语气自然度',
    _ => '改进点',
  };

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
