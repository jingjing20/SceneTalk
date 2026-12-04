import '../scenario/scenario_models.dart';

class PracticeCorrectionData {
  const PracticeCorrectionData({
    required this.category,
    required this.originalSegment,
    required this.suggestedSegment,
    required this.reasonZh,
  });

  final String category;
  final String originalSegment;
  final String suggestedSegment;
  final String reasonZh;

  String get categoryLabel {
    switch (category) {
      case 'grammar':
        return '语法';
      case 'word_choice':
        return '用词';
      case 'chinglish':
        return '中式表达';
      case 'missing_info':
        return '遗漏信息';
      case 'tone':
        return '语气';
      default:
        return '改进建议';
    }
  }

  factory PracticeCorrectionData.fromJson(Map<String, dynamic> json) {
    return PracticeCorrectionData(
      category: json['category']?.toString() ?? 'grammar',
      originalSegment: json['originalSegment']?.toString() ?? '',
      suggestedSegment: json['suggestedSegment']?.toString() ?? '',
      reasonZh: json['reasonZh']?.toString() ?? '',
    );
  }
}

class PracticeAttemptData {
  const PracticeAttemptData({
    required this.evidenceId,
    required this.outcome,
    required this.assistanceLevel,
    required this.userAnswer,
    required this.overallFeedback,
    required this.naturalRewrite,
    required this.corrections,
    required this.createdAt,
  });

  final String evidenceId;
  final String outcome;
  final String assistanceLevel;
  final String userAnswer;
  final String overallFeedback;
  final String naturalRewrite;
  final List<PracticeCorrectionData> corrections;
  final String createdAt;

  bool get isPass => outcome == 'pass';
  bool get isPartial => outcome == 'partial';
  bool get isFail => outcome == 'fail';
  bool get isIndependentPass => isPass && assistanceLevel == 'none';

  String get assistanceLabel {
    switch (assistanceLevel) {
      case 'hint':
        return '关键词提示';
      case 'full_reference':
        return '参考表达';
      case 'none':
      default:
        return '独立作答';
    }
  }

  factory PracticeAttemptData.fromJson(Map<String, dynamic> json) {
    final rawCorrections = json['corrections'] as List<dynamic>? ?? const [];
    return PracticeAttemptData(
      evidenceId: json['evidenceId']?.toString() ?? '',
      outcome: json['outcome']?.toString() ?? 'fail',
      assistanceLevel: json['assistanceLevel']?.toString() ?? 'none',
      userAnswer: json['userAnswer']?.toString() ?? '',
      overallFeedback: json['overallFeedback']?.toString() ?? '',
      naturalRewrite: json['naturalRewrite']?.toString() ?? '',
      corrections: rawCorrections
          .whereType<Map<String, dynamic>>()
          .map(PracticeCorrectionData.fromJson)
          .toList(),
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class PracticeItemData {
  const PracticeItemData({
    required this.id,
    required this.knowledgeItemId,
    required this.itemType,
    required this.sortOrder,
    required this.promptZh,
    required this.partnerLineEn,
    required this.hintKeywords,
    required this.hintPattern,
    required this.referenceAnswerEn,
    required this.latestAttempt,
  });

  final String id;
  final String? knowledgeItemId;
  final String itemType;
  final int sortOrder;
  final String promptZh;
  final String? partnerLineEn;
  final List<String> hintKeywords;
  final String hintPattern;
  final String referenceAnswerEn;
  final PracticeAttemptData? latestAttempt;

  bool get isListening => itemType == 'listening_response';

  PracticeItemData withAttempt(PracticeAttemptData attempt) {
    return PracticeItemData(
      id: id,
      knowledgeItemId: knowledgeItemId,
      itemType: itemType,
      sortOrder: sortOrder,
      promptZh: promptZh,
      partnerLineEn: partnerLineEn,
      hintKeywords: hintKeywords,
      hintPattern: hintPattern,
      referenceAnswerEn: referenceAnswerEn,
      latestAttempt: attempt,
    );
  }

  factory PracticeItemData.fromJson(Map<String, dynamic> json) {
    final rawKeywords = json['hintKeywords'] as List<dynamic>? ?? const [];
    final rawAttempt = json['latestAttempt'] as Map<String, dynamic>?;
    return PracticeItemData(
      id: json['id']?.toString() ?? '',
      knowledgeItemId: json['knowledgeItemId']?.toString(),
      itemType: json['itemType']?.toString() ?? 'speaking_recall',
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 1,
      promptZh: json['promptZh']?.toString() ?? '',
      partnerLineEn: json['partnerLineEn']?.toString(),
      hintKeywords: rawKeywords.map((e) => e.toString()).toList(),
      hintPattern: json['hintPattern']?.toString() ?? '',
      referenceAnswerEn: json['referenceAnswerEn']?.toString() ?? '',
      latestAttempt:
          rawAttempt != null ? PracticeAttemptData.fromJson(rawAttempt) : null,
    );
  }
}

class PracticeSetData {
  const PracticeSetData({
    required this.id,
    required this.version,
    required this.status,
    required this.failureCode,
    required this.failureMessage,
    required this.items,
  });

  final String id;
  final int version;
  final String status;
  final String? failureCode;
  final String? failureMessage;
  final List<PracticeItemData> items;

  bool get isPending => status == 'pending';
  bool get isSucceeded => status == 'succeeded';
  bool get isFailed => status == 'failed';

  factory PracticeSetData.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    return PracticeSetData(
      id: json['id']?.toString() ?? '',
      version: (json['version'] as num?)?.toInt() ?? 1,
      status: json['status']?.toString() ?? 'pending',
      failureCode: json['failureCode']?.toString(),
      failureMessage: json['failureMessage']?.toString(),
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(PracticeItemData.fromJson)
          .toList(),
    );
  }
}

class PracticeLessonHeader {
  const PracticeLessonHeader({
    required this.id,
    required this.title,
    required this.communicationTask,
  });

  final String id;
  final String title;
  final CommunicationTaskItem? communicationTask;

  factory PracticeLessonHeader.fromJson(Map<String, dynamic> json) {
    final rawTask = json['communicationTask'] as Map<String, dynamic>?;
    return PracticeLessonHeader(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      communicationTask:
          rawTask != null ? CommunicationTaskItem.fromJson(rawTask) : null,
    );
  }
}

class LessonPracticeResponse {
  const LessonPracticeResponse({
    required this.lesson,
    required this.hasMaterial,
    required this.practiceSet,
  });

  final PracticeLessonHeader lesson;
  final bool hasMaterial;
  final PracticeSetData? practiceSet;

  factory LessonPracticeResponse.fromJson(Map<String, dynamic> json) {
    final rawSet = json['practiceSet'] as Map<String, dynamic>?;
    return LessonPracticeResponse(
      lesson: PracticeLessonHeader.fromJson(
        (json['lesson'] as Map<String, dynamic>?) ?? const <String, dynamic>{},
      ),
      hasMaterial: json['hasMaterial'] == true,
      practiceSet: rawSet != null ? PracticeSetData.fromJson(rawSet) : null,
    );
  }
}
