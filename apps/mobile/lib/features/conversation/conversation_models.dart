class NextTurnAssistData {
  const NextTurnAssistData({
    required this.hintKeywords,
    required this.hintPattern,
    required this.fullReferenceEn,
  });

  final List<String> hintKeywords;
  final String hintPattern;
  final String fullReferenceEn;

  factory NextTurnAssistData.fromJson(Map<String, dynamic> json) {
    final rawKeywords = json['hintKeywords'] as List<dynamic>? ?? const [];
    return NextTurnAssistData(
      hintKeywords: rawKeywords.map((e) => e.toString()).toList(),
      hintPattern: json['hintPattern'] as String? ?? '',
      fullReferenceEn: json['fullReferenceEn'] as String? ?? '',
    );
  }
}

class ConversationCorrectionData {
  const ConversationCorrectionData({
    required this.category,
    required this.originalSegment,
    required this.suggestedSegment,
    required this.reasonZh,
    required this.knowledgeItemId,
  });

  final String category;
  final String originalSegment;
  final String suggestedSegment;
  final String reasonZh;
  final String? knowledgeItemId;

  String get categoryLabel => switch (category) {
    'grammar' => '语法',
    'word_choice' => '用词',
    'chinglish' => '中式表达',
    'missing_info' => '遗漏信息',
    'tone' => '语气自然度',
    _ => '改进点',
  };

  factory ConversationCorrectionData.fromJson(Map<String, dynamic> json) {
    return ConversationCorrectionData(
      category: json['category'] as String? ?? 'grammar',
      originalSegment: json['originalSegment'] as String? ?? '',
      suggestedSegment: json['suggestedSegment'] as String? ?? '',
      reasonZh: json['reasonZh'] as String? ?? '',
      knowledgeItemId: json['knowledgeItemId'] as String?,
    );
  }
}

class ConversationSummaryFeedbackData {
  const ConversationSummaryFeedbackData({
    required this.outcome,
    required this.overallFeedback,
    required this.strengths,
    required this.corrections,
  });

  final String outcome;
  final String overallFeedback;
  final List<String> strengths;
  final List<ConversationCorrectionData> corrections;

  factory ConversationSummaryFeedbackData.fromJson(Map<String, dynamic> json) {
    final rawStrengths = json['strengths'] as List<dynamic>? ?? const [];
    final rawCorrections = json['corrections'] as List<dynamic>? ?? const [];
    return ConversationSummaryFeedbackData(
      outcome: json['outcome'] as String? ?? 'partial',
      overallFeedback: json['overallFeedback'] as String? ?? '',
      strengths: rawStrengths.map((e) => e.toString()).toList(),
      corrections: rawCorrections
          .whereType<Map<String, dynamic>>()
          .map(ConversationCorrectionData.fromJson)
          .toList(),
    );
  }
}

class ConversationTurnData {
  const ConversationTurnData({
    required this.id,
    required this.turnIndex,
    required this.speaker,
    required this.textEn,
    required this.translationZh,
    required this.inputMode,
    required this.assistanceLevel,
    required this.coachHint,
    required this.createdAt,
  });

  final String id;
  final int turnIndex;
  final String speaker;
  final String textEn;
  final String? translationZh;
  final String? inputMode;
  final String? assistanceLevel;
  final NextTurnAssistData? coachHint;
  final String createdAt;

  bool get isUser => speaker == 'user';

  factory ConversationTurnData.fromJson(Map<String, dynamic> json) {
    final rawHint = json['coachHint'];
    return ConversationTurnData(
      id: json['id'] as String? ?? '',
      turnIndex: (json['turnIndex'] as num?)?.toInt() ?? 0,
      speaker: json['speaker'] as String? ?? 'assistant',
      textEn: json['textEn'] as String? ?? '',
      translationZh: json['translationZh'] as String?,
      inputMode: json['inputMode'] as String?,
      assistanceLevel: json['assistanceLevel'] as String?,
      coachHint: rawHint is Map<String, dynamic>
          ? NextTurnAssistData.fromJson(rawHint)
          : null,
      createdAt: json['createdAt'] as String? ?? '',
    );
  }
}

class ConversationSessionData {
  const ConversationSessionData({
    required this.id,
    required this.status,
    required this.partnerRole,
    required this.sceneContextZh,
    required this.maxTurns,
    required this.turnCount,
    required this.highestAssistanceLevel,
    required this.evidenceId,
    required this.summaryFeedback,
    required this.startedAt,
    required this.completedAt,
    required this.turns,
  });

  final String id;
  final String status;
  final String partnerRole;
  final String sceneContextZh;
  final int maxTurns;
  final int turnCount;
  final String highestAssistanceLevel;
  final String? evidenceId;
  final ConversationSummaryFeedbackData? summaryFeedback;
  final String startedAt;
  final String? completedAt;
  final List<ConversationTurnData> turns;

  bool get isActive => status == 'active';
  bool get isCompleted => status == 'completed';

  NextTurnAssistData? get latestCoachHint {
    for (var i = turns.length - 1; i >= 0; i--) {
      if (!turns[i].isUser && turns[i].coachHint != null) {
        return turns[i].coachHint;
      }
    }
    return null;
  }

  ConversationSessionData copyWith({
    String? status,
    int? turnCount,
    String? highestAssistanceLevel,
    String? evidenceId,
    ConversationSummaryFeedbackData? summaryFeedback,
    String? completedAt,
    List<ConversationTurnData>? turns,
  }) {
    return ConversationSessionData(
      id: id,
      status: status ?? this.status,
      partnerRole: partnerRole,
      sceneContextZh: sceneContextZh,
      maxTurns: maxTurns,
      turnCount: turnCount ?? this.turnCount,
      highestAssistanceLevel:
          highestAssistanceLevel ?? this.highestAssistanceLevel,
      evidenceId: evidenceId ?? this.evidenceId,
      summaryFeedback: summaryFeedback ?? this.summaryFeedback,
      startedAt: startedAt,
      completedAt: completedAt ?? this.completedAt,
      turns: turns ?? this.turns,
    );
  }

  factory ConversationSessionData.fromJson(Map<String, dynamic> json) {
    final rawFeedback = json['summaryFeedback'];
    final rawTurns = json['turns'] as List<dynamic>? ?? const [];
    return ConversationSessionData(
      id: json['id'] as String? ?? '',
      status: json['status'] as String? ?? 'active',
      partnerRole: json['partnerRole'] as String? ?? 'AI Partner',
      sceneContextZh: json['sceneContextZh'] as String? ?? '',
      maxTurns: (json['maxTurns'] as num?)?.toInt() ?? 8,
      turnCount: (json['turnCount'] as num?)?.toInt() ?? 0,
      highestAssistanceLevel:
          json['highestAssistanceLevel'] as String? ?? 'none',
      evidenceId: json['evidenceId'] as String?,
      summaryFeedback: rawFeedback is Map<String, dynamic>
          ? ConversationSummaryFeedbackData.fromJson(rawFeedback)
          : null,
      startedAt: json['startedAt'] as String? ?? '',
      completedAt: json['completedAt'] as String?,
      turns: rawTurns
          .whereType<Map<String, dynamic>>()
          .map(ConversationTurnData.fromJson)
          .toList(),
    );
  }
}

class ConversationLessonBrief {
  const ConversationLessonBrief({
    required this.id,
    required this.title,
    required this.goalDescription,
    required this.successCriteria,
  });

  final String id;
  final String title;
  final String? goalDescription;
  final String? successCriteria;

  factory ConversationLessonBrief.fromJson(Map<String, dynamic> json) {
    final task = json['communicationTask'] as Map<String, dynamic>?;
    return ConversationLessonBrief(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      goalDescription: task?['goalDescription'] as String?,
      successCriteria: task?['successCriteria'] as String?,
    );
  }
}

class LatestConversationResponse {
  const LatestConversationResponse({
    required this.lesson,
    required this.session,
  });

  final ConversationLessonBrief lesson;
  final ConversationSessionData? session;

  factory LatestConversationResponse.fromJson(Map<String, dynamic> json) {
    final rawSession = json['session'];
    return LatestConversationResponse(
      lesson: ConversationLessonBrief.fromJson(
        json['lesson'] as Map<String, dynamic>? ?? const <String, dynamic>{},
      ),
      session: rawSession is Map<String, dynamic>
          ? ConversationSessionData.fromJson(rawSession)
          : null,
    );
  }
}

class TranscribeAudioResult {
  const TranscribeAudioResult({
    required this.transcript,
    required this.durationMs,
    required this.model,
  });

  final String transcript;
  final int? durationMs;
  final String model;

  factory TranscribeAudioResult.fromJson(Map<String, dynamic> json) {
    return TranscribeAudioResult(
      transcript: json['transcript'] as String? ?? '',
      durationMs: (json['durationMs'] as num?)?.toInt(),
      model: json['model'] as String? ?? '',
    );
  }
}

class SubmitTurnResult {
  const SubmitTurnResult({
    required this.turnCount,
    required this.maxTurns,
    required this.highestAssistanceLevel,
    required this.userTurn,
    required this.assistantTurn,
    required this.shouldWrapUp,
  });

  final int turnCount;
  final int maxTurns;
  final String highestAssistanceLevel;
  final ConversationTurnData userTurn;
  final ConversationTurnData assistantTurn;
  final bool shouldWrapUp;

  factory SubmitTurnResult.fromJson(Map<String, dynamic> json) {
    final session = json['session'] as Map<String, dynamic>? ?? const {};
    return SubmitTurnResult(
      turnCount: (session['turnCount'] as num?)?.toInt() ?? 0,
      maxTurns: (session['maxTurns'] as num?)?.toInt() ?? 8,
      highestAssistanceLevel:
          session['highestAssistanceLevel'] as String? ?? 'none',
      userTurn: ConversationTurnData.fromJson(
        json['userTurn'] as Map<String, dynamic>? ?? const {},
      ),
      assistantTurn: ConversationTurnData.fromJson(
        json['assistantTurn'] as Map<String, dynamic>? ?? const {},
      ),
      shouldWrapUp: json['shouldWrapUp'] as bool? ?? false,
    );
  }
}

class FinishConversationResult {
  const FinishConversationResult({
    required this.sessionId,
    required this.evidenceId,
    required this.highestAssistanceLevel,
    required this.feedback,
    required this.completedAt,
  });

  final String sessionId;
  final String evidenceId;
  final String highestAssistanceLevel;
  final ConversationSummaryFeedbackData feedback;
  final String completedAt;

  factory FinishConversationResult.fromJson(Map<String, dynamic> json) {
    return FinishConversationResult(
      sessionId: json['sessionId'] as String? ?? '',
      evidenceId: json['evidenceId'] as String? ?? '',
      highestAssistanceLevel:
          json['highestAssistanceLevel'] as String? ?? 'none',
      feedback: ConversationSummaryFeedbackData.fromJson(json),
      completedAt: json['completedAt'] as String? ?? '',
    );
  }
}
