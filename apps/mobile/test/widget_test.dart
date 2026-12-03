import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:scenetalk_mobile/main.dart';

void main() {
  testWidgets('SceneTalkApp renders cleanly', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: SceneTalkApp()));
    expect(find.byType(SceneTalkApp), findsOneWidget);
  });
}
