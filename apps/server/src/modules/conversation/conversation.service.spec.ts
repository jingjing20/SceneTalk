import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  LearningPathStatus,
  LessonProgressStatus,
} from '@prisma/client';
import {
  AiInvalidOutputError,
  AiTimeoutError,
  SttEmptyTranscriptError,
  SttProviderError,
} from '../../ai/ai-errors';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import { ConversationEvaluationService } from './conversation-evaluation.service';
import { MAX_AUDIO_BYTES } from './conversation.dto';
import { ConversationService } from './conversation.service';
import { ScenarioExamService } from './scenario-exam.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const LESSON_ID = '33333333-3333-4333-8333-333333333333';
const LESSON_ID_2 = '33333333-3333-4333-8333-333333333334';
const SCENARIO_ID = '33333333-3333-4333-8333-333333333399';
const PATH_ID = '33333333-3333-4333-8333-333333333388';
const TASK_ID = '44444444-4444-4444-8444-444444444444';
const SESSION_ID = '55555555-5555-4555-8555-555555555555';
const KNOWLEDGE_ID = '66666666-6666-4666-8666-666666666666';
const KNOWLEDGE_ID_2 = '66666666-6666-4666-8666-666666666667';
const EVIDENCE_ID = '77777777-7777-4777-8777-777777777777';
const IDEM_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const IDEM_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const IDEM_3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const IDEM_FINISH = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function makeLessonFixture() {
  return {
    id: LESSON_ID,
    title: '入境审查：回答基本问题',
    summary: '回答旅行目的与停留时间',
    previewExpressionsJson: ["I'm here for sightseeing."],
    communicationTask: {
      id: TASK_ID,
      goalDescription: '向官员说明旅行目的与停留天数',
      successCriteria: '说清目的和停留时间',
    },
    path: {
      userId: USER_A,
      scenario: { title: '日本旅游机场过关' },
      user: { profile: { selfAssessedLevel: 'beginner' } },
    },
    materials: [
      {
        knowledgeLinks: [
          {
            knowledgeItem: {
              id: KNOWLEDGE_ID,
              expression: "I'm staying here for a week.",
              meaningZh: '我将在这里停留一周。',
            },
          },
        ],
      },
    ],
  };
}

function makeSessionFixture(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-04T03:00:00.000Z');
  return {
    id: SESSION_ID,
    userId: USER_A,
    mode: ConversationSessionMode.practice,
    scenarioId: SCENARIO_ID,
    learningPathId: PATH_ID,
    lessonId: LESSON_ID,
    communicationTaskId: TASK_ID,
    idempotencyKey: IDEM_1,
    status: ConversationSessionStatus.active,
    partnerRole: 'Immigration Officer',
    sceneContextZh: '你在机场入境窗口回答官员问题。',
    maxTurns: 8,
    turnCount: 0,
    hintCount: 0,
    maxHints: null,
    passed: null,
    highestAssistanceLevel: AssistanceLevel.none,
    summaryFeedbackJson: null,
    evidenceId: null,
    startedAt: now,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    communicationTask: makeLessonFixture().communicationTask,
    lesson: makeLessonFixture(),
    turns: [
      {
        id: '88888888-8888-4888-8888-888888888880',
        sessionId: SESSION_ID,
        turnIndex: 0,
        speaker: ConversationSpeaker.assistant,
        textEn: 'Hello, what is the purpose of your visit?',
        translationZh: '您好，您此行的目的是什么？',
        inputMode: null,
        assistanceLevel: null,
        idempotencyKey: null,
        sttDurationMs: null,
        coachHintJson: {
          hintKeywords: ['sightseeing', 'vacation'],
          hintPattern: 'I am here for ...',
          fullReferenceEn: "I'm here for sightseeing.",
        },
        createdAt: now,
      },
    ],
    ...overrides,
  };
}

describe('ConversationService (I4)', () => {
  const createDeps = () => {
    const prisma: any = {
      lesson: { findFirst: jest.fn() },
      scenario: { findFirst: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      lessonProgress: { upsert: jest.fn() },
      conversationSession: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      conversationTurn: {
        create: jest.fn(),
      },
      evidenceRecord: {
        create: jest.fn(),
      },
      errorRecord: {
        create: jest.fn(),
      },
      knowledgeItem: {
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(async (cb: (tx: any) => Promise<unknown>) =>
      cb(prisma),
    );

    const aiQuota = { assertAndConsume: jest.fn().mockResolvedValue(undefined) };
    const coach = {
      generateOpening: jest.fn(),
      generateReply: jest.fn(),
      evaluateSession: jest.fn(),
    };
    const sttClient = {
      transcribe: jest.fn(),
    };
    const masteryDerivation = {
      recomputeKnowledgeItem: jest.fn().mockResolvedValue(null),
    };

    const scenarioExam = new ScenarioExamService(
      prisma,
      aiQuota as any,
      coach as any,
    );
    const evaluation = new ConversationEvaluationService(
      prisma,
      aiQuota as any,
      coach as any,
      masteryDerivation as any,
    );

    const speechTranscription = new SpeechTranscriptionService(
      aiQuota as any,
      sttClient,
    );

    const service = new ConversationService(
      prisma,
      aiQuota as any,
      coach as any,
      scenarioExam,
      evaluation,
      speechTranscription,
    );

    return { prisma, aiQuota, coach, sttClient, masteryDerivation, service };
  };

  it('monotonically tracks highestAssistanceLevel (hint -> none stays hint) and writes Evidence + ErrorRecord and recomputes mastery', async () => {
    const { prisma, coach, masteryDerivation, service } = createDeps();
    const session = makeSessionFixture();

    prisma.conversationSession.findFirst.mockImplementation(() =>
      Promise.resolve({ ...session, turns: [...session.turns] }),
    );

    coach.generateReply.mockResolvedValue({
      replyEn: 'Great! How long will you be staying in Japan?',
      translationZh: '太好了！您将在日本停留多久？',
      taskGoalReached: false,
      shouldWrapUp: false,
      nextTurnAssist: {
        hintKeywords: ['stay', 'one week'],
        hintPattern: 'I will stay for ...',
        fullReferenceEn: "I'm staying here for one week.",
      },
    });

    let turnSeq = 1;
    prisma.conversationTurn.create.mockImplementation(async ({ data }: any) => {
      const created = {
        id: `88888888-8888-4888-8888-88888888880${turnSeq++}`,
        ...data,
        createdAt: new Date('2026-12-04T03:01:00.000Z'),
      };
      session.turns.push(created);
      return created;
    });

    prisma.conversationSession.updateMany.mockImplementation(
      async ({ where, data }: any) => {
        if (
          where.status !== undefined &&
          session.status !== where.status
        ) {
          return { count: 0 };
        }
        if (
          where.turnCount !== undefined &&
          session.turnCount !== where.turnCount
        ) {
          return { count: 0 };
        }
        Object.assign(session, data);
        return { count: 1 };
      },
    );
    prisma.conversationSession.update.mockImplementation(async ({ data }: any) => {
      Object.assign(session, data);
      return { ...session };
    });

    // Turn 1 with hint
    const first = await service.submitTurn(USER_A, SESSION_ID, {
      textEn: 'I am here for sightseeing.',
      inputMode: 'voice',
      assistanceLevel: 'hint',
      sttDurationMs: 1800,
      idempotencyKey: IDEM_1,
    });
    expect(first.session.turnCount).toBe(1);
    expect(first.session.highestAssistanceLevel).toBe(AssistanceLevel.hint);

    // Turn 2 with none -> highestAssistanceLevel must stay hint
    const second = await service.submitTurn(USER_A, SESSION_ID, {
      textEn: 'I am stay here about a week.',
      inputMode: 'voice',
      assistanceLevel: 'none',
      sttDurationMs: 1500,
      idempotencyKey: IDEM_2,
    });
    expect(second.session.turnCount).toBe(2);
    expect(second.session.highestAssistanceLevel).toBe(AssistanceLevel.hint);

    // Finish session
    coach.evaluateSession.mockResolvedValue({
      outcome: 'partial',
      overallFeedback: '目的与停留天数表达清晰，注意 stay 的时态。',
      strengths: ['能够听懂官员提问并直接给出核心信息。'],
      checklist: [],
      demonstratedKnowledgeItemIds: [],
      corrections: [
        {
          category: 'grammar',
          originalSegment: 'I am stay here about a week',
          suggestedSegment: "I'm staying here for about a week",
          reasonZh: 'be 动词后需用现在进行时 staying，并补上介词 for。',
          knowledgeItemId: KNOWLEDGE_ID,
        },
      ],
    });
    prisma.evidenceRecord.create.mockResolvedValue({ id: EVIDENCE_ID });
    prisma.errorRecord.create.mockResolvedValue({ id: 'err-1' });
    prisma.knowledgeItem.updateMany.mockResolvedValue({ count: 1 });

    const finished = await service.finishConversation(USER_A, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
    });

    expect(finished.status).toBe(ConversationSessionStatus.completed);
    expect(finished.highestAssistanceLevel).toBe(AssistanceLevel.hint);
    expect(finished.evidenceId).toBe(EVIDENCE_ID);
    expect(prisma.evidenceRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sourceType: EvidenceSourceType.conversation,
          assistanceLevel: AssistanceLevel.hint,
          communicationTaskId: TASK_ID,
          conversationSessionId: SESSION_ID,
          outcome: EvidenceOutcome.partial,
        }),
      }),
    );
    expect(prisma.errorRecord.create).toHaveBeenCalledTimes(1);
    expect(masteryDerivation.recomputeKnowledgeItem).toHaveBeenCalledWith(
      prisma,
      USER_A,
      KNOWLEDGE_ID,
    );
  });

  it('enforces idempotency on duplicate submitTurn and duplicate finishConversation without calling model twice', async () => {
    const { prisma, coach, service } = createDeps();
    const now = new Date('2026-12-04T03:02:00.000Z');
    const existingSession = makeSessionFixture({
      turnCount: 1,
      highestAssistanceLevel: AssistanceLevel.none,
      turns: [
        ...makeSessionFixture().turns,
        {
          id: 'u-1',
          sessionId: SESSION_ID,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: 'Sightseeing for five days.',
          translationZh: null,
          inputMode: 'text',
          assistanceLevel: AssistanceLevel.none,
          idempotencyKey: IDEM_1,
          sttDurationMs: null,
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: 'a-2',
          sessionId: SESSION_ID,
          turnIndex: 2,
          speaker: ConversationSpeaker.assistant,
          textEn: 'Enjoy your trip!',
          translationZh: '祝您旅途愉快！',
          inputMode: null,
          assistanceLevel: null,
          idempotencyKey: null,
          sttDurationMs: null,
          coachHintJson: {
            hintKeywords: ['thank you', 'bye'],
            hintPattern: 'Thank you ...',
            fullReferenceEn: 'Thank you very much!',
          },
          createdAt: now,
        },
      ],
    });
    prisma.conversationSession.findFirst.mockResolvedValue(existingSession);

    const replayTurn = await service.submitTurn(USER_A, SESSION_ID, {
      textEn: 'Sightseeing for five days.',
      inputMode: 'text',
      assistanceLevel: 'none',
      idempotencyKey: IDEM_1,
    });
    expect(replayTurn.userTurn.id).toBe('u-1');
    expect(replayTurn.assistantTurn.id).toBe('a-2');
    expect(coach.generateReply).not.toHaveBeenCalled();

    // Duplicate finish on already completed session
    const completedSession = makeSessionFixture({
      status: ConversationSessionStatus.completed,
      evidenceId: EVIDENCE_ID,
      completedAt: now,
      summaryFeedbackJson: {
        outcome: EvidenceOutcome.pass,
        overallFeedback: '沟通顺畅自然。',
        strengths: ['表达清晰。'],
        corrections: [],
      },
    });
    prisma.conversationSession.findFirst.mockResolvedValue(completedSession);

    const replayFinish = await service.finishConversation(USER_A, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
    });
    expect(replayFinish.evidenceId).toBe(EVIDENCE_ID);
    expect(coach.evaluateSession).not.toHaveBeenCalled();
    expect(prisma.evidenceRecord.create).not.toHaveBeenCalled();
  });

  it('preserves existing session intact when STT fails/empty or LLM reply fails', async () => {
    const { prisma, coach, sttClient, service } = createDeps();
    prisma.conversationSession.findFirst.mockResolvedValue(makeSessionFixture());

    sttClient.transcribe.mockRejectedValueOnce(new SttEmptyTranscriptError());
    await expect(
      service.transcribeAudio(USER_A, SESSION_ID, {
        buffer: Buffer.from('fake-audio'),
        originalname: 'clip.m4a',
        mimetype: 'audio/mp4',
        size: 10,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.UNPROCESSABLE_ENTITY });

    sttClient.transcribe.mockRejectedValueOnce(new SttProviderError('down'));
    await expect(
      service.transcribeAudio(USER_A, SESSION_ID, {
        buffer: Buffer.from('fake-audio'),
        originalname: 'clip.m4a',
        mimetype: 'audio/mp4',
        size: 10,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });

    coach.generateReply.mockRejectedValueOnce(new AiTimeoutError());
    await expect(
      service.submitTurn(USER_A, SESSION_ID, {
        textEn: 'I am here for sightseeing.',
        inputMode: 'voice',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_3,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.GATEWAY_TIMEOUT });

    expect(prisma.conversationTurn.create).not.toHaveBeenCalled();
    expect(prisma.conversationSession.update).not.toHaveBeenCalled();
  });

  it('enforces maxTurns=8 limit and validates audio file size/type', async () => {
    const { prisma, coach, sttClient, service } = createDeps();
    prisma.conversationSession.findFirst.mockResolvedValue(
      makeSessionFixture({ turnCount: 8, maxTurns: 8 }),
    );

    await expect(
      service.submitTurn(USER_A, SESSION_ID, {
        textEn: 'One more question please.',
        inputMode: 'text',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_3,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(coach.generateReply).not.toHaveBeenCalled();

    prisma.conversationSession.findFirst.mockResolvedValue({
      id: SESSION_ID,
      status: ConversationSessionStatus.active,
    });
    await expect(
      service.transcribeAudio(USER_A, SESSION_ID, {
        buffer: Buffer.alloc(16),
        originalname: 'huge.m4a',
        mimetype: 'audio/mp4',
        size: MAX_AUDIO_BYTES + 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.transcribeAudio(USER_A, SESSION_ID, {
        buffer: Buffer.from('not-audio'),
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 9,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(sttClient.transcribe).not.toHaveBeenCalled();
  });

  it('isolates resources across users with 404 on all endpoints', async () => {
    const { prisma, service } = createDeps();
    prisma.lesson.findFirst.mockResolvedValue(null);
    prisma.conversationSession.findFirst.mockResolvedValue(null);

    await expect(
      service.getLatestConversation(USER_B, LESSON_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.startConversation(USER_B, LESSON_ID, { idempotencyKey: IDEM_1 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.transcribeAudio(USER_B, SESSION_ID, {
        buffer: Buffer.from('abc'),
        originalname: 'a.m4a',
        mimetype: 'audio/mp4',
        size: 3,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.submitTurn(USER_B, SESSION_ID, {
        textEn: 'Hello there',
        inputMode: 'text',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_2,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.finishConversation(USER_B, SESSION_ID, {
        idempotencyKey: IDEM_FINISH,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns 502 AI_INVALID_OUTPUT and writes no dirty evidence when evaluation fails schema twice', async () => {
    const { prisma, aiQuota, sttClient, masteryDerivation } = createDeps();
    const invalidLlm = {
      completeJson: jest.fn().mockResolvedValue({
        content: JSON.stringify({
          outcome: 'partial',
          overallFeedback: '部分达成但未提供纠错。',
          strengths: ['尝试回应了问题。'],
          corrections: [],
        }),
        model: 'fake-llm',
      }),
    };
    const realCoach = new ConversationCoachService(invalidLlm);
    const scenarioExam = new ScenarioExamService(
      prisma,
      aiQuota as any,
      realCoach,
    );
    const evaluation = new ConversationEvaluationService(
      prisma,
      aiQuota as any,
      realCoach,
      masteryDerivation as any,
    );
    const speechTranscription = new SpeechTranscriptionService(
      aiQuota as any,
      sttClient,
    );
    const service = new ConversationService(
      prisma,
      aiQuota as any,
      realCoach,
      scenarioExam,
      evaluation,
      speechTranscription,
    );

    const sessionWithOneTurn = makeSessionFixture({
      turnCount: 1,
      turns: [
        ...makeSessionFixture().turns,
        {
          id: 'u-1',
          sessionId: SESSION_ID,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: 'I am stay here.',
          translationZh: null,
          inputMode: 'voice',
          assistanceLevel: AssistanceLevel.none,
          idempotencyKey: IDEM_1,
          sttDurationMs: 1200,
          coachHintJson: null,
          createdAt: new Date(),
        },
      ],
    });
    prisma.conversationSession.findFirst.mockResolvedValue(sessionWithOneTurn);

    await expect(
      service.finishConversation(USER_A, SESSION_ID, {
        idempotencyKey: IDEM_FINISH,
      }),
    ).rejects.toThrow(HttpException);

    expect(invalidLlm.completeJson).toHaveBeenCalledTimes(2);
    expect(prisma.evidenceRecord.create).not.toHaveBeenCalled();
    expect(prisma.conversationSession.update).not.toHaveBeenCalled();
  });

  it('maps AiInvalidOutputError to 502 AI_INVALID_OUTPUT on finishConversation', async () => {
    const { prisma, coach, service } = createDeps();
    prisma.conversationSession.findFirst.mockResolvedValue(
      makeSessionFixture({
        turnCount: 1,
        turns: [
          ...makeSessionFixture().turns,
          {
            id: 'u-1',
            sessionId: SESSION_ID,
            turnIndex: 1,
            speaker: ConversationSpeaker.user,
            textEn: 'Sightseeing.',
            translationZh: null,
            inputMode: 'text',
            assistanceLevel: AssistanceLevel.none,
            idempotencyKey: IDEM_1,
            sttDurationMs: null,
            coachHintJson: null,
            createdAt: new Date(),
          },
        ],
      }),
    );
    coach.evaluateSession.mockRejectedValue(new AiInvalidOutputError('bad'));

    try {
      await service.finishConversation(USER_A, SESSION_ID, {
        idempotencyKey: IDEM_FINISH,
      });
      fail('Expected 502 error');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(HttpStatus.BAD_GATEWAY);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'AI_INVALID_OUTPUT',
      });
    }
  });

  it('enforces lesson_exam hint limits, blocks full_reference, strips fullReferenceEn, writes demonstrated evidence, and marks lesson completed on pass', async () => {
    const { prisma, coach, masteryDerivation, service } = createDeps();
    const session = makeSessionFixture({
      mode: ConversationSessionMode.lesson_exam,
      maxHints: 1,
      hintCount: 0,
    });

    prisma.conversationSession.findFirst.mockImplementation(() =>
      Promise.resolve({ ...session, turns: [...session.turns] }),
    );
    prisma.conversationSession.updateMany.mockImplementation(
      async ({ where, data }: any) => {
        if (
          where.status !== undefined &&
          session.status !== where.status
        ) {
          return { count: 0 };
        }
        if (
          where.turnCount !== undefined &&
          session.turnCount !== where.turnCount
        ) {
          return { count: 0 };
        }
        Object.assign(session, data);
        return { count: 1 };
      },
    );
    prisma.conversationSession.update.mockImplementation(async ({ data }: any) => {
      Object.assign(session, data);
      return { ...session };
    });

    // Reject full_reference in exam mode
    await expect(
      service.submitTurn(USER_A, SESSION_ID, {
        textEn: "I'm here for sightseeing.",
        inputMode: 'voice',
        assistanceLevel: 'full_reference',
        idempotencyKey: IDEM_1,
      }),
    ).rejects.toMatchObject({
      response: { code: 'EXAM_ASSISTANCE_NOT_ALLOWED' },
    });
    expect(coach.generateReply).not.toHaveBeenCalled();

    // First keyword hint succeeds, increments hintCount to 1, and strips fullReferenceEn
    coach.generateReply.mockResolvedValue({
      replyEn: 'Welcome! How long will you stay?',
      translationZh: '欢迎！您会停留多久？',
      taskGoalReached: false,
      shouldWrapUp: false,
      nextTurnAssist: {
        hintKeywords: ['five days', 'hotel'],
        hintPattern: 'I will stay for ...',
        fullReferenceEn: 'I will stay for five days at Shinjuku Hotel.',
      },
    });
    let turnSeq = 1;
    prisma.conversationTurn.create.mockImplementation(async ({ data }: any) => {
      const created = {
        id: `88888888-8888-4888-8888-88888888890${turnSeq++}`,
        ...data,
        createdAt: new Date(),
      };
      session.turns.push(created);
      return created;
    });

    const firstTurn = await service.submitTurn(USER_A, SESSION_ID, {
      textEn: "I'm here for sightseeing.",
      inputMode: 'voice',
      assistanceLevel: 'hint',
      idempotencyKey: IDEM_1,
    });
    expect(firstTurn.session.hintCount).toBe(1);
    expect(firstTurn.session.maxHints).toBe(1);
    expect(firstTurn.assistantTurn.coachHint?.fullReferenceEn).toBe('');

    // Second keyword hint is rejected
    await expect(
      service.submitTurn(USER_A, SESSION_ID, {
        textEn: "I'll stay for a week.",
        inputMode: 'voice',
        assistanceLevel: 'hint',
        idempotencyKey: IDEM_2,
      }),
    ).rejects.toMatchObject({
      response: { code: 'EXAM_HINT_LIMIT_REACHED' },
    });

    // Second turn with no hint succeeds
    await service.submitTurn(USER_A, SESSION_ID, {
      textEn: "I'm staying here for a week.",
      inputMode: 'text',
      assistanceLevel: 'none',
      idempotencyKey: IDEM_2,
    });

    // Finish exam -> pass with 1 hint and 1 demonstrated knowledge item
    coach.evaluateSession.mockResolvedValue({
      outcome: 'pass',
      overallFeedback: '所有必考要点清晰达成，顺利通过小节通关考。',
      strengths: ['准确说明了来访目的与停留时长。'],
      checklist: [
        {
          label: '说明来访目的',
          lessonId: null,
          passed: true,
          evidenceZh: '准确表达了观光目的。',
        },
        {
          label: '说明停留时长',
          lessonId: null,
          passed: true,
          evidenceZh: '清楚说明停留一周。',
        },
      ],
      demonstratedKnowledgeItems: [{ knowledgeItemId: KNOWLEDGE_ID, matchedUtteranceSegment: "I'm staying here for a week." }],
      corrections: [],
    });
    prisma.evidenceRecord.create.mockResolvedValue({ id: EVIDENCE_ID });
    prisma.lessonProgress.upsert.mockResolvedValue({});

    const finished = await service.finishConversation(USER_A, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
    });

    expect(finished.passed).toBe(true);
    expect(finished.hintCount).toBe(1);
    expect(finished.checklist).toHaveLength(2);
    expect(finished.demonstratedKnowledgeItemIds).toEqual([KNOWLEDGE_ID]);
    // 1 session-level evidence + 1 demonstrated knowledge-item evidence (with communicationTaskId: null)
    expect(prisma.evidenceRecord.create).toHaveBeenCalledTimes(2);
    expect(prisma.evidenceRecord.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          knowledgeItemId: KNOWLEDGE_ID,
          communicationTaskId: null,
          assistanceLevel: AssistanceLevel.hint,
          outcome: EvidenceOutcome.pass,
        }),
      }),
    );
    expect(masteryDerivation.recomputeKnowledgeItem).toHaveBeenCalledWith(
      prisma,
      USER_A,
      KNOWLEDGE_ID,
    );
    expect(prisma.lessonProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          status: LessonProgressStatus.completed,
        }),
      }),
    );
  });

  it('locks scenario_exam until all active lessons pass, then allows starting and passing scenario_exam', async () => {
    const { prisma, coach, service } = createDeps();
    prisma.conversationSession.findUnique.mockResolvedValue(null);

    const makeScenarioRecord = (lesson2Passed: boolean) => ({
      id: SCENARIO_ID,
      userId: USER_A,
      title: '日本旅游酒店入住',
      user: { profile: { selfAssessedLevel: 'beginner' } },
      paths: [
        {
          id: PATH_ID,
          status: LearningPathStatus.succeeded,
          lessons: [
            {
              id: LESSON_ID,
              title: '前台办理入住',
              summary: '报预订信息与拿房卡',
              previewExpressionsJson: ['I have a reservation.'],
              communicationTask: {
                id: TASK_ID,
                goalDescription: '顺利办理入住',
                successCriteria: '说清姓名并确认房型',
              },
              conversationSessions: [{ id: 'pass-1', passed: true }],
              materials: [
                {
                  knowledgeLinks: [
                    {
                      knowledgeItem: {
                        id: KNOWLEDGE_ID,
                        expression: 'I have a reservation.',
                        meaningZh: '我有预订。',
                      },
                    },
                  ],
                },
              ],
            },
            {
              id: LESSON_ID_2,
              title: '退房并寄存行李',
              summary: '确认账单与寄存行李',
              previewExpressionsJson: ['Could you store my luggage?'],
              communicationTask: {
                id: '44444444-4444-4444-8444-444444444445',
                goalDescription: '退房并寄存行李',
                successCriteria: '说明退房与取行李时间',
              },
              conversationSessions: lesson2Passed
                ? [{ id: 'pass-2', passed: true }]
                : [],
              materials: [
                {
                  knowledgeLinks: [
                    {
                      knowledgeItem: {
                        id: KNOWLEDGE_ID_2,
                        expression: 'Could you store my luggage?',
                        meaningZh: '可以帮我寄存行李吗？',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    // Locked when only 1 of 2 lessons passed
    prisma.scenario.findFirst.mockResolvedValueOnce(makeScenarioRecord(false));
    await expect(
      service.startScenarioExam(USER_A, SCENARIO_ID, {
        idempotencyKey: IDEM_1,
      }),
    ).rejects.toMatchObject({
      response: { code: 'SCENARIO_EXAM_LOCKED' },
    });
    expect(coach.generateOpening).not.toHaveBeenCalled();

    // Unlocked when both lessons passed
    prisma.scenario.findFirst.mockResolvedValueOnce(makeScenarioRecord(true));
    prisma.conversationSession.findFirst.mockResolvedValueOnce(null);
    coach.generateOpening.mockResolvedValue({
      partnerRole: 'Hotel Front Desk',
      sceneContextZh: '你正在酒店大堂完成入住到退房的全流程综合考核。',
      openingLineEn: 'Welcome to Sakura Hotel! Do you have a reservation?',
      openingTranslationZh: '欢迎来到樱花酒店！请问您有预订吗？',
      nextTurnAssist: {
        hintKeywords: ['reservation', 'check in'],
        hintPattern: 'Yes, I have a ...',
        fullReferenceEn: 'Yes, I have a reservation under Wang.',
      },
    });
    prisma.conversationSession.create.mockImplementation(async ({ data }: any) => ({
      id: SESSION_ID,
      ...data,
      startedAt: new Date(),
      completedAt: null,
      evidenceId: null,
      summaryFeedbackJson: null,
      turns: [
        {
          id: 't-0',
          turnIndex: 0,
          speaker: ConversationSpeaker.assistant,
          textEn: data.turns.create.textEn,
          translationZh: data.turns.create.translationZh,
          inputMode: null,
          assistanceLevel: null,
          coachHintJson: data.turns.create.coachHintJson,
          createdAt: new Date(),
        },
      ],
    }));

    const started = await service.startScenarioExam(USER_A, SCENARIO_ID, {
      idempotencyKey: IDEM_1,
    });
    expect(started.created).toBe(true);
    expect(started.session.mode).toBe(ConversationSessionMode.scenario_exam);
    expect(started.session.maxHints).toBe(1);
    expect(started.session.maxTurns).toBe(8);
    expect(started.session.turns[0]?.coachHint?.fullReferenceEn).toBe('');
  });

  it('recovers idempotently when concurrent submitTurn hits optimistic lock or P2002 for same idempotencyKey', async () => {
    const { prisma, coach, service } = createDeps();
    const now = new Date('2026-12-04T03:05:00.000Z');
    const initialSession = makeSessionFixture();
    const persistedSession = makeSessionFixture({
      turnCount: 1,
      turns: [
        ...makeSessionFixture().turns,
        {
          id: 'u-concurrent',
          sessionId: SESSION_ID,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: 'I am here for sightseeing.',
          translationZh: null,
          inputMode: 'voice',
          assistanceLevel: AssistanceLevel.none,
          idempotencyKey: IDEM_1,
          sttDurationMs: 1200,
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: 'a-concurrent',
          sessionId: SESSION_ID,
          turnIndex: 2,
          speaker: ConversationSpeaker.assistant,
          textEn: 'Enjoy your trip! How long will you stay?',
          translationZh: '祝您旅途愉快！您会停留多久？',
          inputMode: null,
          assistanceLevel: null,
          idempotencyKey: null,
          sttDurationMs: null,
          coachHintJson: {
            hintKeywords: ['five days'],
            hintPattern: 'I will stay for ...',
            fullReferenceEn: "I'll stay for five days.",
          },
          createdAt: now,
        },
      ],
    });

    prisma.conversationSession.findFirst
      .mockResolvedValueOnce(initialSession)
      .mockResolvedValueOnce(persistedSession);
    prisma.conversationSession.updateMany.mockResolvedValueOnce({ count: 0 });
    coach.generateReply.mockResolvedValueOnce({
      replyEn: 'Duplicate reply that must not be persisted',
      translationZh: '不应落库的重复回复',
      taskGoalReached: false,
      shouldWrapUp: false,
      nextTurnAssist: {
        hintKeywords: ['stay'],
        hintPattern: 'I will stay ...',
        fullReferenceEn: 'I will stay.',
      },
    });

    const result = await service.submitTurn(USER_A, SESSION_ID, {
      textEn: 'I am here for sightseeing.',
      inputMode: 'voice',
      assistanceLevel: 'none',
      sttDurationMs: 1200,
      idempotencyKey: IDEM_1,
    });

    expect(result.userTurn.id).toBe('u-concurrent');
    expect(result.assistantTurn.id).toBe('a-concurrent');
    expect(prisma.conversationTurn.create).not.toHaveBeenCalled();
  });

  it('rejects submitTurn with SESSION_NOT_ACTIVE if session finishes concurrently during LLM call', async () => {
    const { prisma, coach, service } = createDeps();
    const activeSession = makeSessionFixture();
    const completedSession = makeSessionFixture({
      status: ConversationSessionStatus.completed,
      completedAt: new Date('2026-12-04T03:06:00.000Z'),
    });

    prisma.conversationSession.findFirst
      .mockResolvedValueOnce(activeSession)
      .mockResolvedValueOnce(completedSession);
    prisma.conversationSession.updateMany.mockResolvedValueOnce({ count: 0 });
    coach.generateReply.mockResolvedValueOnce({
      replyEn: 'Late reply after finish.',
      translationZh: '结束后的迟到回复。',
      taskGoalReached: false,
      shouldWrapUp: false,
      nextTurnAssist: {
        hintKeywords: ['stay'],
        hintPattern: 'I will stay ...',
        fullReferenceEn: 'I will stay.',
      },
    });

    await expect(
      service.submitTurn(USER_A, SESSION_ID, {
        textEn: 'One more thing.',
        inputMode: 'text',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_2,
      }),
    ).rejects.toMatchObject({
      response: { code: 'SESSION_NOT_ACTIVE' },
    });
    expect(prisma.conversationTurn.create).not.toHaveBeenCalled();
  });

  it('returns existing completed feedback when concurrent finishConversation loses active claim', async () => {
    const { prisma, coach, service } = createDeps();
    const now = new Date('2026-12-04T03:08:00.000Z');
    const activeWithTurn = makeSessionFixture({
      turnCount: 1,
      turns: [
        ...makeSessionFixture().turns,
        {
          id: 'u-1',
          sessionId: SESSION_ID,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: 'Sightseeing for five days.',
          translationZh: null,
          inputMode: 'text',
          assistanceLevel: AssistanceLevel.none,
          idempotencyKey: IDEM_1,
          sttDurationMs: null,
          coachHintJson: null,
          createdAt: now,
        },
      ],
    });
    const completedSession = makeSessionFixture({
      status: ConversationSessionStatus.completed,
      turnCount: 1,
      evidenceId: EVIDENCE_ID,
      completedAt: now,
      summaryFeedbackJson: {
        outcome: 'pass',
        overallFeedback: '表达清晰自然。',
        strengths: ['直接给出目的与天数。'],
        checklist: [],
        demonstratedKnowledgeItemIds: [],
        corrections: [],
      },
    });

    prisma.conversationSession.findFirst
      .mockResolvedValueOnce(activeWithTurn)
      .mockResolvedValueOnce(completedSession);
    prisma.conversationSession.updateMany.mockResolvedValueOnce({ count: 0 });
    coach.evaluateSession.mockResolvedValueOnce({
      outcome: 'pass',
      overallFeedback: '并发产生的第二次评估不应落库。',
      strengths: ['ok'],
      checklist: [],
      demonstratedKnowledgeItemIds: [],
      corrections: [],
    });

    const finished = await service.finishConversation(USER_A, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
    });

    expect(finished.evidenceId).toBe(EVIDENCE_ID);
    expect(finished.overallFeedback).toBe('表达清晰自然。');
    expect(prisma.evidenceRecord.create).not.toHaveBeenCalled();
  });

  it('I9 AC9: excludes listening_intent items from conversation target expressions and never writes evidence for listening_intent IDs in demonstratedKnowledgeItemIds', async () => {
    const { prisma, coach, masteryDerivation, service } = createDeps();
    const now = new Date('2026-12-10T08:00:00.000Z');
    const exprId = '77777777-7777-4777-8777-777777777777';
    const listeningIntentId = '88888888-8888-4888-8888-888888888888';

    const sessionWithListening = makeSessionFixture({
      turnCount: 1,
      turns: [
        ...makeSessionFixture().turns,
        {
          id: 'u-1',
          sessionId: SESSION_ID,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: 'Basic coverage is fine, thanks.',
          translationZh: null,
          inputMode: 'text',
          assistanceLevel: AssistanceLevel.none,
          idempotencyKey: IDEM_1,
          sttDurationMs: null,
          coachHintJson: null,
          createdAt: now,
        },
      ],
      lesson: {
        ...makeSessionFixture().lesson,
        materials: [
          {
            knowledgeLinks: [
              {
                knowledgeItem: {
                  id: exprId,
                  kind: KnowledgeKind.expression,
                  expression: 'Basic coverage is fine.',
                  meaningZh: '基础险就好。',
                  listeningJson: null,
                },
              },
              {
                knowledgeItem: {
                  id: listeningIntentId,
                  kind: KnowledgeKind.listening_intent,
                  expression: 'Do you want full coverage?',
                  meaningZh: '询问是否购买全险',
                  listeningJson: {
                    variants: [
                      {
                        id: 'v1',
                        text: 'Do you want full coverage?',
                        style: 'standard',
                      },
                      {
                        id: 'v2',
                        text: 'Want full protection?',
                        style: 'casual',
                      },
                    ],
                    options: [
                      { id: 'a', textZh: '询问是否购买全险' },
                      { id: 'b', textZh: '其他1' },
                      { id: 'c', textZh: '其他2' },
                      { id: 'd', textZh: '其他3' },
                    ],
                    correctOptionId: 'a',
                    suggestedResponses: [
                      { en: 'Basic coverage is fine.', zh: '基础险就好。' },
                    ],
                  },
                },
              },
            ],
          },
        ],
      },
    });

    prisma.conversationSession.findFirst.mockResolvedValueOnce(
      sessionWithListening,
    );
    prisma.conversationSession.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.conversationSession.update.mockResolvedValueOnce({});
    prisma.evidenceRecord.create.mockResolvedValue({ id: EVIDENCE_ID });
    coach.evaluateSession.mockResolvedValueOnce({
      outcome: 'pass',
      overallFeedback: '表达自然。',
      strengths: ['回应清晰'],
      checklist: [],
      demonstratedKnowledgeItems: [exprId, listeningIntentId].map(knowledgeItemId => ({
        knowledgeItemId, matchedUtteranceSegment: 'Basic coverage is fine',
      })),
      corrections: [],
    });

    const finished = await service.finishConversation(USER_A, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
    });

    expect(coach.evaluateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeItems: [
          {
            id: exprId,
            expression: 'Basic coverage is fine.',
            meaningZh: '基础险就好。',
          },
        ],
      }),
    );

    expect(finished.demonstratedKnowledgeItemIds).toEqual([exprId]);
    const writtenItemIds = prisma.evidenceRecord.create.mock.calls
      .map((call: any[]) => call[0]?.data?.knowledgeItemId)
      .filter(Boolean);
    expect(writtenItemIds).toEqual([exprId]);
    expect(writtenItemIds).not.toContain(listeningIntentId);
    expect(masteryDerivation.recomputeKnowledgeItem).toHaveBeenCalledWith(
      expect.anything(),
      USER_A,
      exprId,
    );
    expect(masteryDerivation.recomputeKnowledgeItem).not.toHaveBeenCalledWith(
      expect.anything(),
      USER_A,
      listeningIntentId,
    );
  });
});
