class ScenarioPreset {
  const ScenarioPreset({
    required this.presetCode,
    required this.title,
    required this.defaultInput,
    required this.category,
    this.hasPrebuiltBundle = false,
    this.prebuiltLessonCount = 0,
  });

  final String presetCode;
  final String title;
  final String defaultInput;
  final String category;
  final bool hasPrebuiltBundle;
  final int prebuiltLessonCount;

  factory ScenarioPreset.fromJson(Map<String, dynamic> json) {
    return ScenarioPreset(
      presetCode: json['presetCode']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      defaultInput: json['defaultInput']?.toString() ?? '',
      category: json['category']?.toString() ?? '',
      hasPrebuiltBundle: json['hasPrebuiltBundle'] == true,
      prebuiltLessonCount:
          (json['prebuiltLessonCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class ScenarioSummary {
  const ScenarioSummary({
    required this.id,
    required this.title,
    this.presetCode,
    required this.latestPathStatus,
    required this.lessonCount,
    required this.completedLessonCount,
    required this.scenarioExamPassed,
    required this.nextLessonTitle,
    required this.updatedAt,
  });

  final String id;
  final String title;
  final String? presetCode;
  final String? latestPathStatus;
  final int lessonCount;
  final int completedLessonCount;
  final bool scenarioExamPassed;
  final String? nextLessonTitle;
  final DateTime updatedAt;

  double get progressRatio => lessonCount <= 0
      ? 0
      : (completedLessonCount / lessonCount).clamp(0.0, 1.0);

  int get progressPercent => (progressRatio * 100).round();

  bool get isAllCompleted =>
      latestPathStatus == 'succeeded' &&
      lessonCount > 0 &&
      completedLessonCount >= lessonCount;

  bool get isReadyForCapstoneExam => isAllCompleted && !scenarioExamPassed;
  bool get isScenarioCleared => isAllCompleted && scenarioExamPassed;

  factory ScenarioSummary.fromJson(Map<String, dynamic> json) {
    return ScenarioSummary(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      presetCode: json['presetCode']?.toString(),
      latestPathStatus: json['latestPathStatus']?.toString(),
      lessonCount: (json['lessonCount'] as num?)?.toInt() ?? 0,
      completedLessonCount:
          (json['completedLessonCount'] as num?)?.toInt() ?? 0,
      scenarioExamPassed: json['scenarioExamPassed'] == true,
      nextLessonTitle: json['nextLessonTitle']?.toString(),
      updatedAt: DateTime.tryParse(json['updatedAt']?.toString() ?? '') ??
          DateTime.now(),
    );
  }
}

class CommunicationTaskItem {
  const CommunicationTaskItem({
    required this.id,
    required this.goalDescription,
    required this.successCriteria,
  });

  final String id;
  final String goalDescription;
  final String successCriteria;

  factory CommunicationTaskItem.fromJson(Map<String, dynamic> json) {
    return CommunicationTaskItem(
      id: json['id']?.toString() ?? '',
      goalDescription: json['goalDescription']?.toString() ?? '',
      successCriteria: json['successCriteria']?.toString() ?? '',
    );
  }
}

class LearningModuleItem {
  const LearningModuleItem({
    required this.id,
    required this.title,
    required this.sortOrder,
  });

  final String id;
  final String title;
  final int sortOrder;

  factory LearningModuleItem.fromJson(Map<String, dynamic> json) {
    return LearningModuleItem(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 1,
    );
  }
}

class LessonItem {
  const LessonItem({
    required this.id,
    required this.moduleId,
    required this.title,
    required this.summary,
    required this.sortOrder,
    required this.previewExpressions,
    required this.progressStatus,
    required this.lessonExamPassed,
    required this.hasMaterial,
    required this.taskMastery,
    required this.communicationTask,
  });

  final String id;
  final String? moduleId;
  final String title;
  final String summary;
  final int sortOrder;
  final List<String> previewExpressions;
  final String progressStatus;
  final bool lessonExamPassed;
  final bool hasMaterial;
  final String taskMastery;
  final CommunicationTaskItem? communicationTask;

  factory LessonItem.fromJson(Map<String, dynamic> json) {
    final rawExpressions = json['previewExpressions'] as List<dynamic>? ?? [];
    final rawTask = json['communicationTask'] as Map<String, dynamic>?;
    final progressStatus = json['progressStatus']?.toString() ?? 'not_started';
    return LessonItem(
      id: json['id']?.toString() ?? '',
      moduleId: json['moduleId']?.toString(),
      title: json['title']?.toString() ?? '',
      summary: json['summary']?.toString() ?? '',
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 1,
      previewExpressions: rawExpressions.map((e) => e.toString()).toList(),
      progressStatus: progressStatus,
      lessonExamPassed:
          json['lessonExamPassed'] == true || progressStatus == 'completed',
      hasMaterial: json['hasMaterial'] == true,
      taskMastery: json['taskMastery']?.toString() ?? 'not_practiced',
      communicationTask:
          rawTask != null ? CommunicationTaskItem.fromJson(rawTask) : null,
    );
  }

  LessonItem copyWith({
    String? title,
    int? sortOrder,
  }) {
    return LessonItem(
      id: id,
      moduleId: moduleId,
      title: title ?? this.title,
      summary: summary,
      sortOrder: sortOrder ?? this.sortOrder,
      previewExpressions: previewExpressions,
      progressStatus: progressStatus,
      lessonExamPassed: lessonExamPassed,
      hasMaterial: hasMaterial,
      taskMastery: taskMastery,
      communicationTask: communicationTask,
    );
  }
}

class LearningPathDetail {
  const LearningPathDetail({
    required this.id,
    required this.version,
    required this.status,
    required this.assumptions,
    required this.failureCode,
    required this.failureMessage,
    required this.passedLessonCount,
    required this.totalLessonCount,
    required this.scenarioExamUnlocked,
    required this.scenarioExamPassed,
    required this.scenarioExamBestAssistance,
    required this.modules,
    required this.lessons,
  });

  final String id;
  final int version;
  final String status;
  final List<String> assumptions;
  final String? failureCode;
  final String? failureMessage;
  final int passedLessonCount;
  final int totalLessonCount;
  final bool scenarioExamUnlocked;
  final bool scenarioExamPassed;
  final String? scenarioExamBestAssistance;
  final List<LearningModuleItem> modules;
  final List<LessonItem> lessons;

  bool get isPending => status == 'pending';
  bool get isSucceeded => status == 'succeeded';
  bool get isFailed => status == 'failed';

  factory LearningPathDetail.fromJson(Map<String, dynamic> json) {
    final rawAssumptions = json['assumptions'] as List<dynamic>? ?? [];
    final rawModules = json['modules'] as List<dynamic>? ?? [];
    final rawLessons = json['lessons'] as List<dynamic>? ?? [];
    final lessons = rawLessons
        .whereType<Map<String, dynamic>>()
        .map(LessonItem.fromJson)
        .toList();
    final total =
        (json['totalLessonCount'] as num?)?.toInt() ?? lessons.length;
    final passed = (json['passedLessonCount'] as num?)?.toInt() ??
        lessons.where((l) => l.lessonExamPassed).length;
    return LearningPathDetail(
      id: json['id']?.toString() ?? '',
      version: (json['version'] as num?)?.toInt() ?? 1,
      status: json['status']?.toString() ?? 'pending',
      assumptions: rawAssumptions.map((e) => e.toString()).toList(),
      failureCode: json['failureCode']?.toString(),
      failureMessage: json['failureMessage']?.toString(),
      passedLessonCount: passed,
      totalLessonCount: total,
      scenarioExamUnlocked: json['scenarioExamUnlocked'] == true,
      scenarioExamPassed: json['scenarioExamPassed'] == true,
      scenarioExamBestAssistance:
          json['scenarioExamBestAssistance']?.toString(),
      modules: rawModules
          .whereType<Map<String, dynamic>>()
          .map(LearningModuleItem.fromJson)
          .toList(),
      lessons: lessons,
    );
  }
}

class ScenarioDetail {
  const ScenarioDetail({
    required this.id,
    required this.title,
    required this.rawInput,
    required this.presetCode,
    required this.currentPath,
  });

  final String id;
  final String title;
  final String rawInput;
  final String? presetCode;
  final LearningPathDetail? currentPath;

  factory ScenarioDetail.fromJson(Map<String, dynamic> json) {
    final rawPath = json['currentPath'] as Map<String, dynamic>?;
    return ScenarioDetail(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      rawInput: json['rawInput']?.toString() ?? '',
      presetCode: json['presetCode']?.toString(),
      currentPath: rawPath != null ? LearningPathDetail.fromJson(rawPath) : null,
    );
  }
}

class CreateScenarioResponse {
  const CreateScenarioResponse({
    required this.scenarioId,
    required this.pathId,
    required this.status,
  });

  final String scenarioId;
  final String pathId;
  final String status;

  factory CreateScenarioResponse.fromJson(Map<String, dynamic> json) {
    return CreateScenarioResponse(
      scenarioId: json['scenarioId']?.toString() ?? '',
      pathId: json['pathId']?.toString() ?? '',
      status: json['status']?.toString() ?? 'pending',
    );
  }
}
