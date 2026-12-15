class NextTurnAssistData {
  const NextTurnAssistData({
    required this.hintKeywords,
    required this.hintPattern,
    required this.fullReferenceEn,
  });

  final List<String> hintKeywords;
  final String hintPattern;
  final String fullReferenceEn;

  bool get hasFullReference => fullReferenceEn.trim().isNotEmpty;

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

class ConversationChecklistItemData {
  const ConversationChecklistItemData({
    required this.label,
    required this.lessonId,
    required this.passed,
    required this.evidenceZh,
  });

  final String label;
  final String? lessonId;
  final bool passed;
  final String evidenceZh;

  factory ConversationChecklistItemData.fromJson(Map<String, dynamic> json) {
    return ConversationChecklistItemData(
      label: json['label'] as String? ?? '',
      lessonId: json['lessonId'] as String?,
      passed: json['passed'] == true,
      evidenceZh: json['evidenceZh'] as String? ?? '',
    );
  }
}

class ConversationSummaryFeedbackData {
  const ConversationSummaryFeedbackData({
    required this.outcome,
    required this.overallFeedback,
    required this.strengths,
    required this.checklist,
    required this.demonstratedKnowledgeItemIds,
    required this.corrections,
  });

  final String outcome;
  final String overallFeedback;
  final List<String> strengths;
  final List<ConversationChecklistItemData> checklist;
  final List<String> demonstratedKnowledgeItemIds;
  final List<ConversationCorrectionData> corrections;

  factory ConversationSummaryFeedbackData.fromJson(Map<String, dynamic> json) {
    final rawStrengths = json['strengths'] as List<dynamic>? ?? const [];
    final rawChecklist = json['checklist'] as List<dynamic>? ?? const [];
    final rawDemonstrated =
        json['demonstratedKnowledgeItemIds'] as List<dynamic>? ?? const [];
    final rawCorrections = json['corrections'] as List<dynamic>? ?? const [];
    return ConversationSummaryFeedbackData(
      outcome: json['outcome'] as String? ?? 'partial',
      overallFeedback: json['overallFeedback'] as String? ?? '',
      strengths: rawStrengths.map((e) => e.toString()).toList(),
      checklist: rawChecklist
          .whereType<Map<String, dynamic>>()
          .map(ConversationChecklistItemData.fromJson)
          .toList(),
      demonstratedKnowledgeItemIds:
          rawDemonstrated.map((e) => e.toString()).toList(),
      corrections: rawCorrections
          .whereType<Map<String, dynamic>>()
          .map(ConversationCorrectionData.fromJson)
          .toList(),
    );
  }
}

class ConversationInteractionMetricsData {
  const ConversationInteractionMetricsData({
    required this.voiceTurnCount,
    required this.textTurnCount,
    required this.partnerTurnCount,
    required this.transcriptRevealCount,
    required this.translationRevealCount,
  });

  static const empty = ConversationInteractionMetricsData(
    voiceTurnCount: 0,
    textTurnCount: 0,
    partnerTurnCount: 0,
    transcriptRevealCount: 0,
    translationRevealCount: 0,
  );

  final int voiceTurnCount;
  final int textTurnCount;
  final int partnerTurnCount;
  final int transcriptRevealCount;
  final int translationRevealCount;

  factory ConversationInteractionMetricsData.fromJson(
    Map<String, dynamic> json,
  ) {
    return ConversationInteractionMetricsData(
      voiceTurnCount: (json['voiceTurnCount'] as num?)?.toInt() ?? 0,
      textTurnCount: (json['textTurnCount'] as num?)?.toInt() ?? 0,
      partnerTurnCount: (json['partnerTurnCount'] as num?)?.toInt() ?? 0,
      transcriptRevealCount:
          (json['transcriptRevealCount'] as num?)?.toInt() ?? 0,
      translationRevealCount:
          (json['translationRevealCount'] as num?)?.toInt() ?? 0,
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
    this.transcriptRevealed = false,
    this.translationRevealed = false,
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
  final bool transcriptRevealed;
  final bool translationRevealed;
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
      transcriptRevealed: json['transcriptRevealed'] == true,
      translationRevealed: json['translationRevealed'] == true,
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
    required this.mode,
    required this.status,
    required this.partnerRole,
    required this.sceneContextZh,
    required this.maxTurns,
    required this.turnCount,
    required this.hintCount,
    required this.maxHints,
    required this.passed,
    required this.highestAssistanceLevel,
    this.interactionMetrics = ConversationInteractionMetricsData.empty,
    required this.evidenceId,
    required this.summaryFeedback,
    required this.startedAt,
    required this.completedAt,
    required this.turns,
  });

  final String id;
  final String mode;
  final String status;
  final String partnerRole;
  final String sceneContextZh;
  final int maxTurns;
  final int turnCount;
  final int hintCount;
  final int? maxHints;
  final bool? passed;
  final String highestAssistanceLevel;
  final ConversationInteractionMetricsData interactionMetrics;
  final String? evidenceId;
  final ConversationSummaryFeedbackData? summaryFeedback;
  final String startedAt;
  final String? completedAt;
  final List<ConversationTurnData> turns;

  bool get isActive => status == 'active';
  bool get isCompleted => status == 'completed';
  bool get isLessonExam => mode == 'lesson_exam';
  bool get isScenarioExam => mode == 'scenario_exam';
  bool get isExam => isLessonExam || isScenarioExam;

  bool get isPureAudioExamPass =>
      isExam &&
      passed == true &&
      hintCount == 0 &&
      highestAssistanceLevel == 'none' &&
      interactionMetrics.textTurnCount == 0 &&
      interactionMetrics.transcriptRevealCount == 0 &&
      interactionMetrics.translationRevealCount == 0;

  int? get remainingHints {
    if (maxHints == null) return null;
    return (maxHints! - hintCount).clamp(0, maxHints!);
  }

  bool get canUseHint => !isExam || (remainingHints ?? 0) > 0;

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
    int? hintCount,
    int? maxHints,
    bool? passed,
    String? highestAssistanceLevel,
    ConversationInteractionMetricsData? interactionMetrics,
    String? evidenceId,
    ConversationSummaryFeedbackData? summaryFeedback,
    String? completedAt,
    List<ConversationTurnData>? turns,
  }) {
    return ConversationSessionData(
      id: id,
      mode: mode,
      status: status ?? this.status,
      partnerRole: partnerRole,
      sceneContextZh: sceneContextZh,
      maxTurns: maxTurns,
      turnCount: turnCount ?? this.turnCount,
      hintCount: hintCount ?? this.hintCount,
      maxHints: maxHints ?? this.maxHints,
      passed: passed ?? this.passed,
      highestAssistanceLevel:
          highestAssistanceLevel ?? this.highestAssistanceLevel,
      interactionMetrics: interactionMetrics ?? this.interactionMetrics,
      evidenceId: evidenceId ?? this.evidenceId,
      summaryFeedback: summaryFeedback ?? this.summaryFeedback,
      startedAt: startedAt,
      completedAt: completedAt ?? this.completedAt,
      turns: turns ?? this.turns,
    );
  }

  factory ConversationSessionData.fromJson(Map<String, dynamic> json) {
    final rawFeedback = json['summaryFeedback'];
    final rawMetrics = json['interactionMetrics'];
    final rawTurns = json['turns'] as List<dynamic>? ?? const [];
    return ConversationSessionData(
      id: json['id'] as String? ?? '',
      mode: json['mode'] as String? ?? 'practice',
      status: json['status'] as String? ?? 'active',
      partnerRole: json['partnerRole'] as String? ?? 'AI Partner',
      sceneContextZh: json['sceneContextZh'] as String? ?? '',
      maxTurns: (json['maxTurns'] as num?)?.toInt() ?? 8,
      turnCount: (json['turnCount'] as num?)?.toInt() ?? 0,
      hintCount: (json['hintCount'] as num?)?.toInt() ?? 0,
      maxHints: (json['maxHints'] as num?)?.toInt(),
      passed: json['passed'] as bool?,
      highestAssistanceLevel:
          json['highestAssistanceLevel'] as String? ?? 'none',
      interactionMetrics: rawMetrics is Map<String, dynamic>
          ? ConversationInteractionMetricsData.fromJson(rawMetrics)
          : ConversationInteractionMetricsData.empty,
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
    required this.scenarioId,
    required this.title,
    required this.nextLessonId,
    required this.lessonExamPassed,
    required this.goalDescription,
    required this.successCriteria,
  });

  final String id;
  final String? scenarioId;
  final String title;
  final String? nextLessonId;
  final bool lessonExamPassed;
  final String? goalDescription;
  final String? successCriteria;

  factory ConversationLessonBrief.fromJson(Map<String, dynamic> json) {
    final task = json['communicationTask'] as Map<String, dynamic>?;
    return ConversationLessonBrief(
      id: json['id'] as String? ?? '',
      scenarioId: json['scenarioId'] as String?,
      title: json['title'] as String? ?? '',
      nextLessonId: json['nextLessonId'] as String?,
      lessonExamPassed: json['lessonExamPassed'] == true,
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

class ScenarioExamTaskBrief {
  const ScenarioExamTaskBrief({
    required this.lessonId,
    required this.title,
    required this.goalDescription,
    required this.successCriteria,
    required this.lessonExamPassed,
  });

  final String lessonId;
  final String title;
  final String goalDescription;
  final String successCriteria;
  final bool lessonExamPassed;

  factory ScenarioExamTaskBrief.fromJson(Map<String, dynamic> json) {
    return ScenarioExamTaskBrief(
      lessonId: json['lessonId'] as String? ?? '',
      title: json['title'] as String? ?? '',
      goalDescription: json['goalDescription'] as String? ?? '',
      successCriteria: json['successCriteria'] as String? ?? '',
      lessonExamPassed: json['lessonExamPassed'] == true,
    );
  }
}

class ScenarioExamBrief {
  const ScenarioExamBrief({
    required this.id,
    required this.title,
    required this.unlocked,
    required this.passedLessonCount,
    required this.totalLessonCount,
    required this.examPassed,
    required this.tasks,
  });

  final String id;
  final String title;
  final bool unlocked;
  final int passedLessonCount;
  final int totalLessonCount;
  final bool examPassed;
  final List<ScenarioExamTaskBrief> tasks;

  factory ScenarioExamBrief.fromJson(Map<String, dynamic> json) {
    final rawTasks = json['tasks'] as List<dynamic>? ?? const [];
    return ScenarioExamBrief(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      unlocked: json['unlocked'] == true,
      passedLessonCount: (json['passedLessonCount'] as num?)?.toInt() ?? 0,
      totalLessonCount: (json['totalLessonCount'] as num?)?.toInt() ?? 0,
      examPassed: json['examPassed'] == true,
      tasks: rawTasks
          .whereType<Map<String, dynamic>>()
          .map(ScenarioExamTaskBrief.fromJson)
          .toList(),
    );
  }
}

class LatestScenarioExamResponse {
  const LatestScenarioExamResponse({
    required this.scenario,
    required this.session,
  });

  final ScenarioExamBrief scenario;
  final ConversationSessionData? session;

  factory LatestScenarioExamResponse.fromJson(Map<String, dynamic> json) {
    final rawSession = json['session'];
    return LatestScenarioExamResponse(
      scenario: ScenarioExamBrief.fromJson(
        json['scenario'] as Map<String, dynamic>? ?? const <String, dynamic>{},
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
    required this.mode,
    required this.turnCount,
    required this.maxTurns,
    required this.hintCount,
    required this.maxHints,
    required this.highestAssistanceLevel,
    required this.interactionMetrics,
    required this.userTurn,
    required this.assistantTurn,
    required this.shouldWrapUp,
  });

  final String mode;
  final int turnCount;
  final int maxTurns;
  final int hintCount;
  final int? maxHints;
  final String highestAssistanceLevel;
  final ConversationInteractionMetricsData interactionMetrics;
  final ConversationTurnData userTurn;
  final ConversationTurnData assistantTurn;
  final bool shouldWrapUp;

  factory SubmitTurnResult.fromJson(Map<String, dynamic> json) {
    final session = json['session'] as Map<String, dynamic>? ?? const {};
    final rawMetrics = session['interactionMetrics'];
    return SubmitTurnResult(
      mode: session['mode'] as String? ?? 'practice',
      turnCount: (session['turnCount'] as num?)?.toInt() ?? 0,
      maxTurns: (session['maxTurns'] as num?)?.toInt() ?? 8,
      hintCount: (session['hintCount'] as num?)?.toInt() ?? 0,
      maxHints: (session['maxHints'] as num?)?.toInt(),
      highestAssistanceLevel:
          session['highestAssistanceLevel'] as String? ?? 'none',
      interactionMetrics: rawMetrics is Map<String, dynamic>
          ? ConversationInteractionMetricsData.fromJson(rawMetrics)
          : ConversationInteractionMetricsData.empty,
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
    required this.mode,
    required this.evidenceId,
    required this.highestAssistanceLevel,
    required this.hintCount,
    required this.maxHints,
    required this.passed,
    required this.interactionMetrics,
    required this.feedback,
    required this.completedAt,
  });

  final String sessionId;
  final String mode;
  final String evidenceId;
  final String highestAssistanceLevel;
  final int hintCount;
  final int? maxHints;
  final bool? passed;
  final ConversationInteractionMetricsData interactionMetrics;
  final ConversationSummaryFeedbackData feedback;
  final String completedAt;

  factory FinishConversationResult.fromJson(Map<String, dynamic> json) {
    final rawMetrics = json['interactionMetrics'];
    return FinishConversationResult(
      sessionId: json['sessionId'] as String? ?? '',
      mode: json['mode'] as String? ?? 'practice',
      evidenceId: json['evidenceId'] as String? ?? '',
      highestAssistanceLevel:
          json['highestAssistanceLevel'] as String? ?? 'none',
      hintCount: (json['hintCount'] as num?)?.toInt() ?? 0,
      maxHints: (json['maxHints'] as num?)?.toInt(),
      passed: json['passed'] as bool?,
      interactionMetrics: rawMetrics is Map<String, dynamic>
          ? ConversationInteractionMetricsData.fromJson(rawMetrics)
          : ConversationInteractionMetricsData.empty,
      feedback: ConversationSummaryFeedbackData.fromJson(json),
      completedAt: json['completedAt'] as String? ?? '',
    );
  }
}
