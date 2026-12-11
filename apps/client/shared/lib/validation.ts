import { dialog } from '@repo/ui-composition';

export const showValidationAlert = async (messages: readonly string[], title = '입력 내용을 확인해 주세요'): Promise<void> => {
  const unique = [...new Set(messages.map((message) => message.trim()).filter(Boolean))];
  if (!unique.length) return;
  await dialog.alert({
    title,
    description: unique.length > 1 ? unique.map((message) => `• ${message}`).join('\n') : unique[0]
  });
};
