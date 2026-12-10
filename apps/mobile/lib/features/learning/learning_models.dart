import '../scenario/scenario_models.dart';

class LessonOutlineData {
  const LessonOutlineData({
    required this.id,
    required this.scenarioId,
    required this.title,
    required this.summary,
    required this.communicationTask,
  });

  final String id;
  final String scenarioId;
  final String title;
  final String summary;
  final CommunicationTaskItem? communicationTask;

  factory LessonOutlineData.fromJson(Map<String, dynamic> json) {
    final rawTask = json['communicationTask'] as Map<String, dynamic>?;
    return LessonOutlineData(
      id: json['id']?.toString() ?? '',
      scenarioId: json['scenarioId']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      summary: json['summary']?.toString() ?? '',
      communicationTask:
          rawTask != null ? CommunicationTaskItem.fromJson(rawTask) : null,
    );
  }
}

class MaterialExpressionItem {
  const MaterialExpressionItem({
    required this.knowledgeItemId,
    required this.role,
    required this.usageSlot,
    required this.english,
    required this.meaningZh,
    required this.usageNote,
    required this.exampleEn,
    required this.exampleZh,
  });

  final String knowledgeItemId;
  final String role;
  final String usageSlot;
  final String english;
  final String meaningZh;
  final String usageNote;
  final String exampleEn;
  final String exampleZh;

  bool get isSpeaking => role == 'speaking';

  factory MaterialExpressionItem.fromJson(Map<String, dynamic> json) {
    return MaterialExpressionItem(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      role: json['role']?.toString() ?? 'speaking',
      usageSlot: json['usageSlot']?.toString() ?? 'phrase',
      english: json['english']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      usageNote: json['usageNote']?.toString() ?? '',
      exampleEn: json['exampleEn']?.toString() ?? '',
      exampleZh: json['exampleZh']?.toString() ?? '',
    );
  }
}

class MaterialExpressionGroup {
  const MaterialExpressionGroup({
    required this.title,
    required this.sortOrder,
    required this.expressions,
  });

  final String title;
  final int sortOrder;
  final List<MaterialExpressionItem> expressions;

  factory MaterialExpressionGroup.fromJson(Map<String, dynamic> json) {
    final rawList = json['expressions'] as List<dynamic>? ?? const [];
    return MaterialExpressionGroup(
      title: json['title']?.toString() ?? '',
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 1,
      expressions: rawList
          .whereType<Map<String, dynamic>>()
          .map(MaterialExpressionItem.fromJson)
          .toList(),
    );
  }
}

class DialogueTurnItem {
  const DialogueTurnItem({
    required this.speaker,
    required this.isLearner,
    required this.english,
    required this.chinese,
  });

  final String speaker;
  final bool isLearner;
  final String english;
  final String chinese;

  factory DialogueTurnItem.fromJson(Map<String, dynamic> json) {
    return DialogueTurnItem(
      speaker: json['speaker']?.toString() ?? '',
      isLearner: json['isLearner'] == true,
      english: json['english']?.toString() ?? '',
      chinese: json['chinese']?.toString() ?? '',
    );
  }
}

class LessonDialogueData {
  const LessonDialogueData({
    required this.setting,
    required this.turns,
  });

  final String setting;
  final List<DialogueTurnItem> turns;

  factory LessonDialogueData.fromJson(Map<String, dynamic> json) {
    final rawTurns = json['turns'] as List<dynamic>? ?? const [];
    return LessonDialogueData(
      setting: json['setting']?.toString() ?? '',
      turns: rawTurns
          .whereType<Map<String, dynamic>>()
          .map(DialogueTurnItem.fromJson)
          .toList(),
    );
  }
}

class ListeningVariantItem {
  const ListeningVariantItem({
    required this.id,
    required this.text,
    required this.style,
  });

  final String id;
  final String text;
  final String style;

  String get styleLabel => switch (style) {
    'standard' => '标准说法',
    'casual' => '口语随意',
    'paraphrase' => '换词改述',
    _ => style,
  };

  factory ListeningVariantItem.fromJson(Map<String, dynamic> json) {
    return ListeningVariantItem(
      id: json['id']?.toString() ?? '',
      text: json['text']?.toString() ?? '',
      style: json['style']?.toString() ?? 'standard',
    );
  }
}

class ListeningOptionItem {
  const ListeningOptionItem({
    required this.id,
    required this.textZh,
  });

  final String id;
  final String textZh;

  factory ListeningOptionItem.fromJson(Map<String, dynamic> json) {
    return ListeningOptionItem(
      id: json['id']?.toString() ?? '',
      textZh: json['textZh']?.toString() ?? '',
    );
  }
}

class ListeningSuggestedResponseItem {
  const ListeningSuggestedResponseItem({
    required this.en,
    required this.zh,
  });

  final String en;
  final String zh;

  factory ListeningSuggestedResponseItem.fromJson(Map<String, dynamic> json) {
    return ListeningSuggestedResponseItem(
      en: json['en']?.toString() ?? '',
      zh: json['zh']?.toString() ?? '',
    );
  }
}

class ListeningIntentItem {
  const ListeningIntentItem({
    required this.knowledgeItemId,
    required this.meaningZh,
    required this.usageNote,
    required this.variants,
    required this.options,
    required this.suggestedResponses,
  });

  final String knowledgeItemId;
  final String meaningZh;
  final String usageNote;
  final List<ListeningVariantItem> variants;
  final List<ListeningOptionItem> options;
  final List<ListeningSuggestedResponseItem> suggestedResponses;

  factory ListeningIntentItem.fromJson(Map<String, dynamic> json) {
    final rawVariants = json['variants'] as List<dynamic>? ?? const [];
    final rawOptions = json['options'] as List<dynamic>? ?? const [];
    final rawResponses =
        json['suggestedResponses'] as List<dynamic>? ?? const [];
    return ListeningIntentItem(
      knowledgeItemId: json['knowledgeItemId']?.toString() ?? '',
      meaningZh: json['meaningZh']?.toString() ?? '',
      usageNote: json['usageNote']?.toString() ?? '',
      variants: rawVariants
          .whereType<Map<String, dynamic>>()
          .map(ListeningVariantItem.fromJson)
          .toList(),
      options: rawOptions
          .whereType<Map<String, dynamic>>()
          .map(ListeningOptionItem.fromJson)
          .toList(),
      suggestedResponses: rawResponses
          .whereType<Map<String, dynamic>>()
          .map(ListeningSuggestedResponseItem.fromJson)
          .toList(),
    );
  }
}

class ListeningCheckResult {
  const ListeningCheckResult({
    required this.evidenceId,
    required this.outcome,
    required this.correctOptionId,
    required this.assistanceLevel,
    required this.previousMasteryState,
    required this.newMasteryState,
    required this.nextReviewAt,
  });

  final String evidenceId;
  final String outcome;
  final String correctOptionId;
  final String assistanceLevel;
  final String previousMasteryState;
  final String newMasteryState;
  final String? nextReviewAt;

  bool get isPass => outcome == 'pass';

  factory ListeningCheckResult.fromJson(Map<String, dynamic> json) {
    return ListeningCheckResult(
      evidenceId: json['evidenceId']?.toString() ?? '',
      outcome: json['outcome']?.toString() ?? 'fail',
      correctOptionId: json['correctOptionId']?.toString() ?? '',
      assistanceLevel: json['assistanceLevel']?.toString() ?? 'none',
      previousMasteryState:
          json['previousMasteryState']?.toString() ?? 'exposed',
      newMasteryState: json['newMasteryState']?.toString() ?? 'exposed',
      nextReviewAt: json['nextReviewAt']?.toString(),
    );
  }
}

class LessonMaterialContent {
  const LessonMaterialContent({
    required this.lessonOverview,
    required this.groups,
    this.listeningIntents = const [],
    required this.dialogue,
  });

  final String lessonOverview;
  final List<MaterialExpressionGroup> groups;
  final List<ListeningIntentItem> listeningIntents;
  final LessonDialogueData dialogue;

  bool get hasListeningIntents => listeningIntents.isNotEmpty;

  int get totalExpressions =>
      groups.fold<int>(0, (sum, group) => sum + group.expressions.length);

  factory LessonMaterialContent.fromJson(Map<String, dynamic> json) {
    final rawGroups = json['groups'] as List<dynamic>? ?? const [];
    final rawIntents = json['listeningIntents'] as List<dynamic>? ?? const [];
    final rawDialogue = json['dialogue'] as Map<String, dynamic>?;
    return LessonMaterialContent(
      lessonOverview: json['lessonOverview']?.toString() ?? '',
      groups: rawGroups
          .whereType<Map<String, dynamic>>()
          .map(MaterialExpressionGroup.fromJson)
          .toList(),
      listeningIntents: rawIntents
          .whereType<Map<String, dynamic>>()
          .map(ListeningIntentItem.fromJson)
          .toList(),
      dialogue: rawDialogue != null
          ? LessonDialogueData.fromJson(rawDialogue)
          : const LessonDialogueData(setting: '', turns: []),
    );
  }
}

class LessonMaterialData {
  const LessonMaterialData({
    required this.id,
    required this.version,
    required this.status,
    required this.content,
    required this.failureCode,
    required this.failureMessage,
  });

  final String id;
  final int version;
  final String status;
  final LessonMaterialContent? content;
  final String? failureCode;
  final String? failureMessage;

  bool get isPending => status == 'pending';
  bool get isSucceeded => status == 'succeeded';
  bool get isFailed => status == 'failed';

  factory LessonMaterialData.fromJson(Map<String, dynamic> json) {
    final rawContent = json['content'] as Map<String, dynamic>?;
    return LessonMaterialData(
      id: json['id']?.toString() ?? '',
      version: (json['version'] as num?)?.toInt() ?? 1,
      status: json['status']?.toString() ?? 'pending',
      content:
          rawContent != null ? LessonMaterialContent.fromJson(rawContent) : null,
      failureCode: json['failureCode']?.toString(),
      failureMessage: json['failureMessage']?.toString(),
    );
  }
}

class LessonProgressData {
  const LessonProgressData({
    required this.status,
    required this.lastSection,
    required this.checkedItemIds,
    required this.completedAt,
  });

  final String status;
  final String lastSection;
  final List<String> checkedItemIds;
  final String? completedAt;

  bool get isCompleted => status == 'completed';

  factory LessonProgressData.fromJson(Map<String, dynamic> json) {
    final rawChecked = json['checkedItemIds'] as List<dynamic>? ?? const [];
    return LessonProgressData(
      status: json['status']?.toString() ?? 'not_started',
      lastSection: json['lastSection']?.toString() ?? 'expressions',
      checkedItemIds: rawChecked.map((e) => e.toString()).toList(),
      completedAt: json['completedAt']?.toString(),
    );
  }
}

class LessonMaterialResponse {
  const LessonMaterialResponse({
    required this.lesson,
    required this.material,
    required this.progress,
    required this.nextLessonId,
  });

  final LessonOutlineData lesson;
  final LessonMaterialData? material;
  final LessonProgressData progress;
  final String? nextLessonId;

  factory LessonMaterialResponse.fromJson(Map<String, dynamic> json) {
    final rawMaterial = json['material'] as Map<String, dynamic>?;
    return LessonMaterialResponse(
      lesson: LessonOutlineData.fromJson(
        (json['lesson'] as Map<String, dynamic>?) ?? const <String, dynamic>{},
      ),
      material:
          rawMaterial != null ? LessonMaterialData.fromJson(rawMaterial) : null,
      progress: LessonProgressData.fromJson(
        (json['progress'] as Map<String, dynamic>?) ?? const <String, dynamic>{},
      ),
      nextLessonId: json['nextLessonId']?.toString(),
    );
  }
}

class ShadowingTokenData {
  const ShadowingTokenData({
    required this.text,
    required this.status,
  });

  final String text;
  final String status;

  bool get isMatched => status == 'matched';

  factory ShadowingTokenData.fromJson(Map<String, dynamic> json) {
    return ShadowingTokenData(
      text: json['text']?.toString() ?? '',
      status: json['status']?.toString() ?? 'missing',
    );
  }
}

class ShadowingCheckResult {
  const ShadowingCheckResult({
    required this.targetText,
    required this.transcript,
    required this.durationMs,
    required this.model,
    required this.matchRatio,
    required this.isCloseMatch,
    required this.tokens,
    required this.missingWords,
    required this.extraWords,
  });

  final String targetText;
  final String transcript;
  final int? durationMs;
  final String model;
  final double matchRatio;
  final bool isCloseMatch;
  final List<ShadowingTokenData> tokens;
  final List<String> missingWords;
  final List<String> extraWords;

  factory ShadowingCheckResult.fromJson(Map<String, dynamic> json) {
    final rawTokens = json['tokens'] as List<dynamic>? ?? const [];
    final rawMissing = json['missingWords'] as List<dynamic>? ?? const [];
    final rawExtra = json['extraWords'] as List<dynamic>? ?? const [];
    return ShadowingCheckResult(
      targetText: json['targetText']?.toString() ?? '',
      transcript: json['transcript']?.toString() ?? '',
      durationMs: (json['durationMs'] as num?)?.toInt(),
      model: json['model']?.toString() ?? '',
      matchRatio: (json['matchRatio'] as num?)?.toDouble() ?? 0,
      isCloseMatch: json['isCloseMatch'] == true,
      tokens: rawTokens
          .whereType<Map<String, dynamic>>()
          .map(ShadowingTokenData.fromJson)
          .toList(),
      missingWords: rawMissing.map((e) => e.toString()).toList(),
      extraWords: rawExtra.map((e) => e.toString()).toList(),
    );
  }
}
