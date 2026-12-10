import {
  ErrorCategory,
  KnowledgeKind,
  KnowledgeMasteryState,
} from '@prisma/client';
import { z } from 'zod';

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess((val) => {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }, z.string().max(maxLength).optional());

const optionalEnum = <T extends Record<string, string>>(enumObj: T) =>
  z.preprocess((val) => {
    if (typeof val === 'string' && val.trim().length === 0) {
      return undefined;
    }
    return val;
  }, z.nativeEnum(enumObj).optional());

const optionalQueryInt = (min: number, max: number, fallback: number) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return fallback;
    if (typeof val === 'number') return val;
    if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) {
      return Number.parseInt(val.trim(), 10);
    }
    return val;
  }, z.number().int().min(min).max(max));

const optionalUuid = () =>
  z.preprocess((val) => {
    if (typeof val === 'string' && val.trim().length === 0) {
      return undefined;
    }
    return val;
  }, z.string().uuid().optional());

export const listKnowledgeItemsQuerySchema = z.object({
  q: optionalTrimmedString(100),
  scenarioId: optionalUuid(),
  kind: optionalEnum(KnowledgeKind),
  masteryState: optionalEnum(KnowledgeMasteryState),
  limit: optionalQueryInt(1, 100, 30),
  offset: optionalQueryInt(0, 100_000, 0),
});

export const listKnowledgeErrorsQuerySchema = z.object({
  scenarioId: optionalUuid(),
  category: optionalEnum(ErrorCategory),
  q: optionalTrimmedString(100),
  limit: optionalQueryInt(1, 100, 30),
  offset: optionalQueryInt(0, 100_000, 0),
});

export type ListKnowledgeItemsQuery = z.infer<typeof listKnowledgeItemsQuerySchema>;
export type ListKnowledgeErrorsQuery = z.infer<typeof listKnowledgeErrorsQuerySchema>;
