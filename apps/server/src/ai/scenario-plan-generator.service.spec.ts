import { AiInvalidOutputError } from './ai-errors';
import { LlmClient } from './llm-client.interface';
import { ScenarioPlanGeneratorService } from './scenario-plan-generator.service';

const VALID_PLAN_JSON = JSON.stringify({
  scenarioTitle: '海外餐厅点餐',
  complexity: 'simple',
  assumptions: ['默认普通餐厅就餐'],
  modules: [],
  lessons: [
    {
      moduleTempKey: null,
      title: '入座与饮品',
      summary: '说明人数并点水',
      sortOrder: 1,
      communicationTask: {
        goalDescription: '向服务员说明人数',
        successCriteria: '完整表达人数与饮品',
      },
      previewExpressions: ['A table for two, please.', 'Just tap water, please.'],
    },
    {
      moduleTempKey: null,
      title: '点餐与结账',
      summary: '点主菜并结账',
      sortOrder: 2,
      communicationTask: {
        goalDescription: '点主菜并请求账单',
        successCriteria: '完成点单和结账',
      },
      previewExpressions: ['I would like the pasta.', 'Could we get the check, please?'],
    },
  ],
});

describe('ScenarioPlanGeneratorService', () => {
  it('retries once and succeeds when first output is invalid JSON', async () => {
    const completeJson = jest
      .fn()
      .mockResolvedValueOnce({ content: '{bad json', model: 'stub' })
      .mockResolvedValueOnce({ content: VALID_PLAN_JSON, model: 'stub' });

    const client: LlmClient = { completeJson };
    const service = new ScenarioPlanGeneratorService(client);

    const plan = await service.generate({
      rawInput: '餐厅点餐',
      selfAssessedLevel: 'beginner',
    });

    expect(completeJson).toHaveBeenCalledTimes(2);
    expect(plan.scenarioTitle).toBe('海外餐厅点餐');
  });

  it('throws AiInvalidOutputError when both initial and retry outputs fail validation', async () => {
    const completeJson = jest
      .fn()
      .mockResolvedValue({ content: JSON.stringify({ lessons: [] }), model: 'stub' });

    const client: LlmClient = { completeJson };
    const service = new ScenarioPlanGeneratorService(client);

    await expect(
      service.generate({
        rawInput: '餐厅点餐',
        selfAssessedLevel: 'beginner',
      }),
    ).rejects.toThrow(AiInvalidOutputError);

    expect(completeJson).toHaveBeenCalledTimes(2);
  });

  it('fails fast without retrying when LLM explicitly returns INVALID_SCENARIO', async () => {
    const completeJson = jest.fn().mockResolvedValue({
      content: JSON.stringify({ error: 'INVALID_SCENARIO' }),
      model: 'stub',
    });

    const client: LlmClient = { completeJson };
    const service = new ScenarioPlanGeneratorService(client);

    await expect(
      service.generate({
        rawInput: 'asdfghjkl 12345',
        selfAssessedLevel: 'beginner',
      }),
    ).rejects.toThrow(AiInvalidOutputError);

    expect(completeJson).toHaveBeenCalledTimes(1);
  });
});
