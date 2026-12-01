import React from 'react';
import { ActionRow, Button, StatePanel } from '@tdn/shared';
import { CampaignApiError } from './api';

export const WorldErrorPanel: React.FC<{ error: unknown; onRetry?: () => void; notFoundMessage?: string }> = ({ error, onRetry, notFoundMessage = 'Материал недоступен или не найден' }) => {
  const apiError = error instanceof CampaignApiError ? error : undefined;
  const message = apiError?.unknownOutcome || apiError?.status === 0
    ? 'Результат операции неизвестен. Проверьте данные перед продолжением.'
    : apiError?.status === 400 ? 'Проверьте введённые данные.'
      : apiError?.status === 403 ? 'Доступ к материалу изменился.'
        : apiError?.status === 404 ? notFoundMessage
          : apiError?.status === 409 ? 'Данные изменились. Проверьте актуальную версию перед продолжением.'
            : apiError?.status === 503 ? 'Сервис временно недоступен.'
              : 'Не удалось выполнить операцию.';
  return <StatePanel kind={apiError?.status === 404 ? 'empty' : 'error'} actions={onRetry
    ? <ActionRow><Button type="button" size="small" onClick={onRetry}>Повторить</Button></ActionRow>
    : undefined}>{message}</StatePanel>;
};
