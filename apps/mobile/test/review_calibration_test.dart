import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:scenetalk_mobile/features/review/review_models.dart';
import 'package:scenetalk_mobile/features/review/widgets/review_queue_list_view.dart';
import 'package:scenetalk_mobile/features/review/widgets/review_feedback_section.dart';
import 'package:scenetalk_mobile/features/review/widgets/review_listening_panel.dart';
import 'package:scenetalk_mobile/features/review/widgets/review_prompt_card.dart';

void main() {
  test('home only summarizes non-empty due categories', () {
    final summary = ReviewSummaryData.fromJson({
      'topDueItems': [
        {'expression': 'secret'},
      ],
      'dueBreakdown': {
        'recentErrorCount': 2,
        'needsIndependentCount': 0,
        'scheduledDueCount': 3,
      },
    });
    expect(summary.dueLabels, ['近期出错 2 条', '到期复验 3 条']);
  });

  testWidgets('due and early cards show no answers, including old errors', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(375, 1100));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    const item = {
      'knowledgeItemId': 'k1',
      'expression': 'secret expression',
      'meaningZh': '正确选项',
      'sourceLessonTitle': '工作职责',
      'masteryState': 'independent',
      'priorityReason': 'needs_independent',
      'latestError': {
        'category': 'grammar',
        'wrongText': 'secret error',
        'correctedText': 'secret correction',
      },
    };
    final queue = ReviewQueueData.fromJson({
      'dailyPlan': {
        'sessionItemIds': ['k1'],
      },
      'dueItems': [item],
      'masteredItems': [
        {...item, 'kind': 'listening_intent', 'knowledgeItemId': 'k2'},
      ],
    });
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ReviewQueueListView(
            queue: queue,
            showMasteredSection: true,
            onRefresh: () async {},
            onStartDailySession: () {},
            onStartReviewList: (_) {},
            onToggleMasteredSection: () {},
          ),
        ),
      ),
    );
    expect(find.textContaining('工作职责'), findsNWidgets(2));
    expect(find.textContaining('语法'), findsNWidgets(2));
    expect(find.textContaining('secret'), findsNothing);
    expect(find.textContaining('正确选项'), findsNothing);
  });

  testWidgets('drill hides the promotion advice while retaining the task', (
    tester,
  ) async {
    for (final drill in [true, false]) {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ReviewPromptCard(
              isDrill: drill,
              prompt: ReviewPromptData.fromJson({'promptZh': '请介绍你的工作'}),
              speakingKey: null,
              revealPartnerLine: false,
              onSpeakPartnerLine: () {},
              onToggleRevealPartnerLine: () {},
            ),
          ),
        ),
      );
      expect(find.textContaining('请介绍你的工作'), findsOneWidget);
      expect(
        find.textContaining('尽量无提示作答'),
        drill ? findsNothing : findsOneWidget,
      );
    }
  });

  testWidgets(
    'listening reveals the interval reason and the original audio text',
    (tester) async {
      const message = '刚做过强化练习，本次计为巩固，间隔后再独立复验。';
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: ReviewListeningPanel(
                prompt: ReviewPromptData.fromJson({
                  'variantText': 'Coffee or tea?',
                }),
                result: ReviewAttemptData.fromJson({
                  'outcome': 'pass',
                  'reviewMode': 'blind',
                  'overallFeedback': message,
                  'previousMasteryState': 'retained',
                  'newMasteryState': 'retained',
                  'scheduledIntervalHours': 72,
                }),
                selectedOptionId: 'a',
                usedAssistance: false,
                showTranscript: false,
                submitting: false,
                errorMessage: null,
                speakingKey: null,
                hasNextItem: false,
                isSingleItemLaunch: false,
                onPlayNormal: () {},
                onPlaySlow: () {},
                onRevealTranscript: () {},
                onSelectOption: (_) {},
                onSubmit: () {},
                onSpeakText: (_, _, _) {},
                onNextOrFinish: () {},
              ),
            ),
          ),
        ),
      );
      expect(find.text(message), findsOneWidget);
      expect(find.text('Coffee or tea?'), findsOneWidget);
    },
  );

  for (final (outcome, status, button) in [
    ('pass', 'verified', '再练一遍'),
    ('partial', 'not_applicable', '再练一遍'),
    ('fail', 'not_applicable', '再练一遍'),
    ('pass', 'synonym_pass', '用「look after」补说'),
    ('pass', 'verification_failed', '用「look after」补说'),
  ]) {
    testWidgets('offers the correct drill for $outcome / $status', (
      tester,
    ) async {
      var retried = false;
      final result = ReviewAttemptData.fromJson({
        'outcome': outcome,
        'reviewMode': 'blind',
        'targetExpression': 'look after',
        'targetVerificationStatus': status,
        'previousMasteryState': 'independent',
        'newMasteryState': 'independent',
      });
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                ReviewFeedbackSection(
                  result: result,
                  speakingKey: null,
                  hasNextItem: true,
                  isSingleItemLaunch: false,
                  onSpeakRewrite: () {},
                  onRetry: () {
                    retried = true;
                  },
                  onNextOrFinish: () {},
                ),
              ],
            ),
          ),
        ),
      );
      if (status == 'verification_failed') {
        expect(find.textContaining('同义'), findsNothing);
        expect(find.textContaining('未能可靠核实'), findsOneWidget);
      }
      await tester.tap(find.text(button));
      expect(retried, isTrue);
    });
  }
}
