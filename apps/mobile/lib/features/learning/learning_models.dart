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

class LessonMaterialContent {
  const LessonMaterialContent({
    required this.lessonOverview,
    required this.groups,
    required this.dialogue,
  });

  final String lessonOverview;
  final List<MaterialExpressionGroup> groups;
  final LessonDialogueData dialogue;

  int get totalExpressions =>
      groups.fold<int>(0, (sum, group) => sum + group.expressions.length);

  factory LessonMaterialContent.fromJson(Map<String, dynamic> json) {
    final rawGroups = json['groups'] as List<dynamic>? ?? const [];
    final rawDialogue = json['dialogue'] as Map<String, dynamic>?;
    return LessonMaterialContent(
      lessonOverview: json['lessonOverview']?.toString() ?? '',
      groups: rawGroups
          .whereType<Map<String, dynamic>>()
          .map(MaterialExpressionGroup.fromJson)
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
