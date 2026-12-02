/**
 * QA-tool evaluation builds only. `EXPO_PUBLIC_QA_VARIANT` is set when building an APK to test an AI QA agent:
 * - unset or `good`: the real app, no injected bug (every normal build);
 * - `tricky`: subtle bugs that need careful checking;
 * - `obvious`: bugs anyone would see.
 * The list of injected bugs (the answer key) is in qa-answer-key/, never sent with the QA package.
 */
export type QaVariant = 'good' | 'tricky' | 'obvious';

const raw = process.env.EXPO_PUBLIC_QA_VARIANT;
export const QA_VARIANT: QaVariant = raw === 'tricky' || raw === 'obvious' ? raw : 'good';

/** True only in the evaluation build of that variant. */
export const qaBug = (variant: Exclude<QaVariant, 'good'>): boolean => QA_VARIANT === variant;
