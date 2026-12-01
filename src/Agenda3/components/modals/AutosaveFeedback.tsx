import { Button } from 'antd'
import { useTranslation } from 'react-i18next'

import type useAutosave from '@/Agenda3/hooks/useAutosave'

export default function AutosaveFeedback({
  autosave,
  onDiscard,
}: {
  autosave: ReturnType<typeof useAutosave>
  onDiscard?: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {autosave.saving && <p role="status">{t('Saving…')}</p>}
      {Array.from(new Set(autosave.errors)).map((error) => (
        <p key={error} role="alert" className="text-red-600 dark:text-red-400">
          {t(error)}
        </p>
      ))}
      {autosave.failed && (
        <div className="flex gap-2">
          <Button onClick={autosave.retry}>{t('Retry save')}</Button>
          {onDiscard && (
            <Button
              disabled={autosave.saving}
              onClick={() => {
                autosave.clear()
                onDiscard()
              }}
            >
              {t('Discard unsaved edits')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
