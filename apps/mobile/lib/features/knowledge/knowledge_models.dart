import '../learning/learning_models.dart';

String usageSlotLabel(String slot) => switch (slot) {
  'phrase' => '核心短语',
  'sentence' => '实用整句',
  'pattern' => '高频句型',
  _ => slot,
};

String errorCategoryLabel(String category) => switch (category) {
  'grammar' => '语法',
  'word_choice' => '选词',
  'chinglish' => '中式表达',
  'missing_info' => '遗漏信息',
  'tone' => '语气',
  _ => category,
};

String evidenceSourceLabel(String sourceType) => switch (sourceType) {
  'review' => '复习',
  'conversation' => '陪练',
  'practice' => '练习',
  _ => sourceType,
};

String assistanceLevelLabel(String level) => switch (level) {
  'none' => '无提示',
  'hint' => '关键词提示',
  'full_reference' => '看参考表达',
  _ => level,
};

String evidenceOutcomeLabel(String outcome) => switch (outcome) {
  'pass' => '通过',
  'partial' => '部分达成',
  'fail' => '未达成',
  _ => outcome,
};

class KnowledgeSummaryData {
  const KnowledgeSummaryData({
    required this.totalCount,
    required this.unseenCount,
    required this.exposedCount,
    required this.assistedCount,
    required this.independentCount,
    required this.retainedCount,
    required this.totalErrorCount,
  });

  final int totalCount;
  final int unseenCount;
  final int exposedCount;
  final int assistedCount;
  final int independentCount;
  final int retainedCount;
  final int totalErrorCount;

  int countForState(String? state) => switch (state) {
    null => totalCount,
    'unseen' => unseenCount,
    'exposed' => exposedCount,
    'assisted' => assistedCount,
    'independent' => independentCount,
    'retained' => retainedCount,
    _ => 0,
  };

  factory KnowledgeSummaryData.fromJson(Map<String, dynamic> json) {
    return KnowledgeSummaryData(
      totalCount: (json['totalCount'] as num?)?.toInt() ?? 0,
      unseenCount: (json['unseenCount'] as num?)?.toInt() ?? 0,
      exposedCount: (json['exposedCount'] as num?)?.toInt() ?? 0,
      assistedCount: (json['assistedCount'] as num?)?.toInt() ?? 0,
      independentCount: (json['independentCount'] as num?)?.toInt() ?? 0,
      retainedCount: (json['retainedCount'] as num?)?.toInt() ?? 0,
      totalErrorCount: (json['totalErrorCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class KnowledgeListItemData {
  const KnowledgeListItemData({
    required this.knowledgeItemId,
    this.kind = 'expression',
    required this.expression,
    required this.meaningZh,
    required this.usageSlot,
    required this.usageNote,
    required this.exampleEn,
    required this.exampleZh,
    required this.masteryState,
    required this.sourceScenarioTitle,
    required this.sourceLessonTitle,
    required this.evidenceCount,
    required this.errorCount,
    required this.lastReviewedAt,
    required this.nextReviewAt,
  });

  final String knowledgeItemId;
  final String kind;
  final String expression;
  final String meaningZh;
  final String usageSlot;
  final String usageNote;
  final String exampleEn;
  final String exampleZh;
  final String masteryState;
  final String? sourceScenarioTitle;
  final String? sourceLessonTitle;
  final int evidenceCount;
  final int errorCount;
  final DateTime? lastReviewedAt;
  final DateTime? nextReviewAt;

  bool get isListeningIntent => kind == 'listening_intent';

  String? get sourceLabel {
    if (sourceScenarioTitle != null && sourceLessonTitle != null) {
      return '$sourceScenarioTitle · $sourceLessonTitle';
    }
    return sourceLessonTitle ?? sourceScenarioTitle;
  }

  factory KnowledgeListItemData.fromJson(Map<String, dynamic> json) {
    return KnowledgeListItemData(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      kind: json['kind']?.toString() ?? 'expression',
      expression: json['expression']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      usageSlot: json['usageSlot']?.toString() ?? 'sentence',
      usageNote: json['usageNote']?.toString() ?? '',
      exampleEn: json['exampleEn']?.toString() ?? '',
      exampleZh: json['exampleZh']?.toString() ?? '',
      masteryState: json['masteryState']?.toString() ?? 'exposed',
      sourceScenarioTitle: json['sourceScenarioTitle']?.toString(),
      sourceLessonTitle: json['sourceLessonTitle']?.toString(),
      evidenceCount: (json['evidenceCount'] as num?)?.toInt() ?? 0,
      errorCount: (json['errorCount'] as num?)?.toInt() ?? 0,
      lastReviewedAt: _parseDateTime(json['lastReviewedAt']),
      nextReviewAt: _parseDateTime(json['nextReviewAt']),
    );
  }
}

class KnowledgeScenarioOptionData {
  const KnowledgeScenarioOptionData({
    required this.scenarioId,
    required this.scenarioTitle,
    required this.scenarioArchived,
  });

  final String scenarioId;
  final String scenarioTitle;
  final bool scenarioArchived;

  factory KnowledgeScenarioOptionData.fromJson(Map<String, dynamic> json) {
    return KnowledgeScenarioOptionData(
      scenarioId: json['scenarioId']?.toString() ?? '',
      scenarioTitle: json['scenarioTitle']?.toString() ?? '',
      scenarioArchived: json['scenarioArchived'] == true,
    );
  }
}

class KnowledgeListPageData {
  const KnowledgeListPageData({
    required this.summary,
    required this.scenarios,
    required this.total,
    required this.hasMore,
    required this.items,
  });

  final KnowledgeSummaryData summary;
  final List<KnowledgeScenarioOptionData> scenarios;
  final int total;
  final bool hasMore;
  final List<KnowledgeListItemData> items;

  factory KnowledgeListPageData.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final rawScenarios = json['scenarios'] as List<dynamic>? ?? const [];
    return KnowledgeListPageData(
      summary: KnowledgeSummaryData.fromJson(
        json['summary'] as Map<String, dynamic>? ?? const <String, dynamic>{},
      ),
      scenarios: rawScenarios
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeScenarioOptionData.fromJson)
          .toList(),
      total: (json['total'] as num?)?.toInt() ?? 0,
      hasMore: json['hasMore'] == true,
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeListItemData.fromJson)
          .toList(),
    );
  }
}

class KnowledgeSourceData {
  const KnowledgeSourceData({
    required this.lessonId,
    required this.lessonTitle,
    required this.scenarioId,
    required this.scenarioTitle,
    required this.scenarioArchived,
  });

  final String lessonId;
  final String lessonTitle;
  final String scenarioId;
  final String scenarioTitle;
  final bool scenarioArchived;

  factory KnowledgeSourceData.fromJson(Map<String, dynamic> json) {
    return KnowledgeSourceData(
      lessonId: json['lessonId']?.toString() ?? '',
      lessonTitle: json['lessonTitle']?.toString() ?? '',
      scenarioId: json['scenarioId']?.toString() ?? '',
      scenarioTitle: json['scenarioTitle']?.toString() ?? '',
      scenarioArchived: json['scenarioArchived'] == true,
    );
  }
}

class KnowledgeEvidenceData {
  final String? reviewMode;
  final String? targetVerificationStatus;

  String get sourceLabel => sourceType != 'review'
      ? evidenceSourceLabel(sourceType)
      : switch (reviewMode) {
          'blind' => '盲测复习',
          'drill' => '强化练习',
          _ => '旧版复验',
        };

  String? get verificationLabel => switch (targetVerificationStatus) {
    'verified' => '已核实目标表达',
    'synonym_pass' => '同义表达达意，目标表达待验证',
    'verification_failed' => '已达意，目标表达未能核实',
    _ => null,
  };

  const KnowledgeEvidenceData({
    this.reviewMode,
    this.targetVerificationStatus,
    required this.evidenceId,
    required this.sourceType,
    required this.assistanceLevel,
    required this.outcome,
    required this.userAnswer,
    required this.overallFeedback,
    required this.naturalRewrite,
    required this.lessonTitle,
    required this.createdAt,
  });

  final String evidenceId;
  final String sourceType;
  final String assistanceLevel;
  final String outcome;
  final String userAnswer;
  final String? overallFeedback;
  final String? naturalRewrite;
  final String? lessonTitle;
  final DateTime createdAt;

  factory KnowledgeEvidenceData.fromJson(Map<String, dynamic> json) {
    return KnowledgeEvidenceData(
      reviewMode: json['reviewMode']?.toString(),
      targetVerificationStatus: json['targetVerificationStatus']?.toString(),
      evidenceId: json['evidenceId']?.toString() ?? '',
      sourceType: json['sourceType']?.toString() ?? 'review',
      assistanceLevel: json['assistanceLevel']?.toString() ?? 'none',
      outcome: json['outcome']?.toString() ?? 'partial',
      userAnswer: json['userAnswer']?.toString() ?? '',
      overallFeedback: json['overallFeedback']?.toString(),
      naturalRewrite: json['naturalRewrite']?.toString(),
      lessonTitle: json['lessonTitle']?.toString(),
      createdAt: _parseDateTime(json['createdAt']) ?? DateTime.now(),
    );
  }
}

class KnowledgeDetailErrorData {
  const KnowledgeDetailErrorData({
    required this.errorId,
    required this.errorCategory,
    required this.wrongText,
    required this.correctedText,
    required this.reasonZh,
    required this.sourceType,
    required this.lessonTitle,
    required this.createdAt,
  });

  final String errorId;
  final String errorCategory;
  final String wrongText;
  final String correctedText;
  final String reasonZh;
  final String sourceType;
  final String? lessonTitle;
  final DateTime createdAt;

  factory KnowledgeDetailErrorData.fromJson(Map<String, dynamic> json) {
    return KnowledgeDetailErrorData(
      errorId: json['errorId']?.toString() ?? '',
      errorCategory: json['errorCategory']?.toString() ?? 'grammar',
      wrongText: json['wrongText']?.toString() ?? '',
      correctedText: json['correctedText']?.toString() ?? '',
      reasonZh: json['reasonZh']?.toString() ?? '',
      sourceType: json['sourceType']?.toString() ?? 'review',
      lessonTitle: json['lessonTitle']?.toString(),
      createdAt: _parseDateTime(json['createdAt']) ?? DateTime.now(),
    );
  }
}

class KnowledgeDetailData {
  const KnowledgeDetailData({
    required this.knowledgeItemId,
    this.kind = 'expression',
    required this.expression,
    required this.meaningZh,
    required this.usageSlot,
    required this.usageNote,
    required this.exampleEn,
    required this.exampleZh,
    this.variants = const [],
    this.suggestedResponses = const [],
    required this.masteryState,
    required this.lastReviewedAt,
    required this.nextReviewAt,
    required this.sources,
    required this.evidences,
    required this.errors,
  });

  final String knowledgeItemId;
  final String kind;
  final String expression;
  final String meaningZh;
  final String usageSlot;
  final String usageNote;
  final String exampleEn;
  final String exampleZh;
  final List<ListeningVariantItem> variants;
  final List<ListeningSuggestedResponseItem> suggestedResponses;
  final String masteryState;
  final DateTime? lastReviewedAt;
  final DateTime? nextReviewAt;
  final List<KnowledgeSourceData> sources;
  final List<KnowledgeEvidenceData> evidences;
  final List<KnowledgeDetailErrorData> errors;

  bool get isListeningIntent => kind == 'listening_intent';

  factory KnowledgeDetailData.fromJson(Map<String, dynamic> json) {
    final rawSources = json['sources'] as List<dynamic>? ?? const [];
    final rawEvidences = json['evidences'] as List<dynamic>? ?? const [];
    final rawErrors = json['errors'] as List<dynamic>? ?? const [];
    final rawVariants = json['variants'] as List<dynamic>? ?? const [];
    final rawResponses =
        json['suggestedResponses'] as List<dynamic>? ?? const [];
    return KnowledgeDetailData(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      kind: json['kind']?.toString() ?? 'expression',
      expression: json['expression']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      usageSlot: json['usageSlot']?.toString() ?? 'sentence',
      usageNote: json['usageNote']?.toString() ?? '',
      exampleEn: json['exampleEn']?.toString() ?? '',
      exampleZh: json['exampleZh']?.toString() ?? '',
      variants: rawVariants
          .whereType<Map<String, dynamic>>()
          .map(ListeningVariantItem.fromJson)
          .toList(),
      suggestedResponses: rawResponses
          .whereType<Map<String, dynamic>>()
          .map(ListeningSuggestedResponseItem.fromJson)
          .toList(),
      masteryState: json['masteryState']?.toString() ?? 'exposed',
      lastReviewedAt: _parseDateTime(json['lastReviewedAt']),
      nextReviewAt: _parseDateTime(json['nextReviewAt']),
      sources: rawSources
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeSourceData.fromJson)
          .toList(),
      evidences: rawEvidences
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeEvidenceData.fromJson)
          .toList(),
      errors: rawErrors
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeDetailErrorData.fromJson)
          .toList(),
    );
  }
}

class ErrorCategoryCountsData {
  const ErrorCategoryCountsData({
    required this.total,
    required this.grammar,
    required this.wordChoice,
    required this.chinglish,
    required this.missingInfo,
    required this.tone,
  });

  final int total;
  final int grammar;
  final int wordChoice;
  final int chinglish;
  final int missingInfo;
  final int tone;

  int countForCategory(String? category) => switch (category) {
    null => total,
    'grammar' => grammar,
    'word_choice' => wordChoice,
    'chinglish' => chinglish,
    'missing_info' => missingInfo,
    'tone' => tone,
    _ => 0,
  };

  factory ErrorCategoryCountsData.fromJson(Map<String, dynamic> json) {
    return ErrorCategoryCountsData(
      total: (json['total'] as num?)?.toInt() ?? 0,
      grammar: (json['grammar'] as num?)?.toInt() ?? 0,
      wordChoice: (json['word_choice'] as num?)?.toInt() ?? 0,
      chinglish: (json['chinglish'] as num?)?.toInt() ?? 0,
      missingInfo: (json['missing_info'] as num?)?.toInt() ?? 0,
      tone: (json['tone'] as num?)?.toInt() ?? 0,
    );
  }
}

class KnowledgeErrorItemData {
  const KnowledgeErrorItemData({
    required this.errorId,
    required this.errorCategory,
    required this.wrongText,
    required this.correctedText,
    required this.reasonZh,
    required this.sourceType,
    required this.sourceScenarioTitle,
    required this.sourceLessonTitle,
    required this.knowledgeItemId,
    required this.knowledgeExpression,
    required this.knowledgeMasteryState,
    required this.createdAt,
  });

  final String errorId;
  final String errorCategory;
  final String wrongText;
  final String correctedText;
  final String reasonZh;
  final String sourceType;
  final String? sourceScenarioTitle;
  final String? sourceLessonTitle;
  final String? knowledgeItemId;
  final String? knowledgeExpression;
  final String? knowledgeMasteryState;
  final DateTime createdAt;

  String get sourceDisplay {
    final prefix = evidenceSourceLabel(sourceType);
    if (sourceLessonTitle != null && sourceLessonTitle!.isNotEmpty) {
      return '$prefix · $sourceLessonTitle';
    }
    if (sourceScenarioTitle != null && sourceScenarioTitle!.isNotEmpty) {
      return '$prefix · $sourceScenarioTitle';
    }
    return prefix;
  }

  factory KnowledgeErrorItemData.fromJson(Map<String, dynamic> json) {
    return KnowledgeErrorItemData(
      errorId: json['errorId']?.toString() ?? '',
      errorCategory: json['errorCategory']?.toString() ?? 'grammar',
      wrongText: json['wrongText']?.toString() ?? '',
      correctedText: json['correctedText']?.toString() ?? '',
      reasonZh: json['reasonZh']?.toString() ?? '',
      sourceType: json['sourceType']?.toString() ?? 'review',
      sourceScenarioTitle: json['sourceScenarioTitle']?.toString(),
      sourceLessonTitle: json['sourceLessonTitle']?.toString(),
      knowledgeItemId: json['knowledgeItemId']?.toString(),
      knowledgeExpression: json['knowledgeExpression']?.toString(),
      knowledgeMasteryState: json['knowledgeMasteryState']?.toString(),
      createdAt: _parseDateTime(json['createdAt']) ?? DateTime.now(),
    );
  }
}

class KnowledgeErrorListPageData {
  const KnowledgeErrorListPageData({
    required this.categoryCounts,
    required this.scenarios,
    required this.total,
    required this.hasMore,
    required this.items,
  });

  final ErrorCategoryCountsData categoryCounts;
  final List<KnowledgeScenarioOptionData> scenarios;
  final int total;
  final bool hasMore;
  final List<KnowledgeErrorItemData> items;

  factory KnowledgeErrorListPageData.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final rawScenarios = json['scenarios'] as List<dynamic>? ?? const [];
    return KnowledgeErrorListPageData(
      categoryCounts: ErrorCategoryCountsData.fromJson(
        json['categoryCounts'] as Map<String, dynamic>? ??
            const <String, dynamic>{},
      ),
      scenarios: rawScenarios
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeScenarioOptionData.fromJson)
          .toList(),
      total: (json['total'] as num?)?.toInt() ?? 0,
      hasMore: json['hasMore'] == true,
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(KnowledgeErrorItemData.fromJson)
          .toList(),
    );
  }
}

DateTime? _parseDateTime(Object? raw) {
  if (raw == null) return null;
  final str = raw.toString();
  if (str.isEmpty) return null;
  return DateTime.tryParse(str);
}
