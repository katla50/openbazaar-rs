import { canCheckNow, settingsSummary } from '../updateView'
import { formatNumber } from "../format";
import { t } from '../i18n'
import { UpdateProgress } from './UpdateBanner'
import type { DesktopUpdater } from './useDesktopUpdater'

const TONE_CLASS = { ok: '', busy: 'is-loading', down: 'is-offline' } as const

const checkedAt = (seconds: number | null) => (seconds ? new Date(seconds * 1000).toLocaleString() : null)

/** Settings › App updates: the version, the automatic check, and an update in progress. */
export function UpdateSettings({ updater }: { updater: DesktopUpdater }) {
  const { status, busy, actionError } = updater
  const summary = status ? settingsSummary(status) : null
  const last = status ? checkedAt(status.checked_at) : null
  return <div className='ob-settings-page'>
    <header className='ob-settings-heading'>
      <h1>{t('updateSettings.title')}</h1>
      <p>{t('updateSettings.intro')}</p>
    </header>
    {!updater.available && <p className='ob-settings-notice'>{t('updateSettings.desktopOnly')}</p>}
    {updater.available && !status && <p role='status'>{t('updateSettings.reading')}</p>}
    {status && summary && <section className='ob-settings-card ob-update-card' aria-labelledby='ob-update-title'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-update-title'>{t('updateSettings.version', { version: status.current_version })}</h2>
      </header>
      <div className='ob-update-summary' role='status'>
        <span className={`ob-status-dot ${TONE_CLASS[summary.tone]}`} aria-hidden='true'/>
        <strong>{summary.text}</strong>
      </div>
      {summary.progress && <div className='ob-update-progress'>
        <UpdateProgress progress={summary.progress} label={t('updateSettings.downloadProgress')}/>
        <p className='ob-update-detail'>
          {summary.progress.percentLabel && <span>{summary.progress.percentLabel}</span>}
          <span>{summary.progress.detail}</span>
        </p>
      </div>}
      {summary.warning && <p className='ob-update-warning'>{summary.warning}</p>}
      {summary.notes && <details className='ob-update-notes' open>
        <summary>{t("update.releaseNotes")}</summary>
        <p>{summary.notes}</p>
      </details>}
      <div className='ob-update-actions'>
        {summary.actions.includes('install') && <button type='button' className='ob-primary' disabled={busy} onClick={() => void updater.install()}>{t('update.downloadInstall')}</button>}
        {summary.actions.includes('retry') && <button type='button' className='ob-primary' disabled={busy} onClick={() => void updater.retry()}>{t('update.retry')}</button>}
        {summary.actions.includes('cancel') && <button type='button' className='ob-secondary' disabled={busy} onClick={() => void updater.cancel()}>{t('common.cancel')}</button>}
        <button type='button' className='ob-secondary' disabled={!canCheckNow(status, busy)} onClick={() => void updater.check()}>{t('updateSettings.check')}</button>
      </div>
      {actionError && <p className='ob-form-error' role='alert'>{actionError}</p>}
      <label className='ob-check ob-update-auto'>
        <input type='checkbox' checked={status.automatic} disabled={!status.can_check || busy} onChange={event => void updater.toggleAutomatic(event.target.checked)}/>
        {t('updateSettings.auto')}
      </label>
      {last && <p className='ob-settings-footnote'>{t('updateSettings.lastChecked', { when: last })}</p>}
    </section>}
  </div>
}
