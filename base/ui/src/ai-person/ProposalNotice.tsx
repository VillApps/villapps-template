import { useState } from 'react'
import { EngineError, hasRule, type ProposalSummary } from '../../../sdk'
import { useEngine } from '../engine/EngineContext'
import { useI18n, useT } from '../i18n/I18n'
import { useAtomLabels } from '../permissions/labels'
import { useAiPerson } from './AiPerson'

/**
 * The AI's proposals waiting for the person: how many there are and, for each, which screen, whether it is new or
 * changes a record, who proposed it and when. "Revisar" opens its filled form; nothing is saved until the person
 * saves. With a form open it does not navigate: it says so, and what was typed is not lost.
 */
export function ProposalNotice() {
  const { proposals, error } = useAiPerson()
  const t = useT()
  if (proposals.length === 0 && !error) return null
  return (
    <section className="banner banner-ai proposals" role="status" aria-label={t('proposal.title')}>
      {error ? (
        <p>
          {t('proposal.list_failed')} {error.message}
        </p>
      ) : null}
      {proposals.length > 0 ? (
        <>
          <strong>{t(proposals.length === 1 ? 'proposal.pending.one' : 'proposal.pending.other', { n: proposals.length })}</strong>
          <details open={proposals.length <= 3}>
            <summary>{t('proposal.show')}</summary>
            <ul>
              {proposals.map((proposal) => (
                <ProposalLine key={proposal.id} proposal={proposal} />
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </section>
  )
}

function ProposalLine({ proposal }: { proposal: ProposalSummary }) {
  const { client, appId } = useEngine()
  const { bridge, reload } = useAiPerson()
  const { language } = useI18n()
  const t = useT()
  const labels = useAtomLabels()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const screen = labels.screenTitle(proposal.screen)
  const review = async () => {
    // It is already the form the person has open (the proposal took the window there when it arrived).
    if (bridge.form?.report().proposal === proposal.id) return setFailure(null)
    setBusy(true)
    setFailure(null)
    const result = await bridge.go({ screen: proposal.screen, proposal: proposal.id, ...(proposal.record === null ? {} : { record: proposal.record }) }, { anyScreen: true })
    setBusy(false)
    if (result === 'form_open') setFailure(t('proposal.finish_form'))
    else if (result !== 'arrived') setFailure(t('proposal.not_opened'))
  }
  const discard = async () => {
    setBusy(true)
    setFailure(null)
    try {
      await client.discardProposal(appId, proposal.id)
    } catch (error) {
      // It was no longer there: what the person wanted has already happened.
      if (!hasRule(error, 'proposal_unknown')) setFailure(error instanceof EngineError ? error.message : String(error))
    } finally {
      setBusy(false)
      reload()
    }
  }
  return (
    <li data-proposal={proposal.id}>
      <span>{proposal.record === null ? t('proposal.new', { screen }) : t('proposal.edit', { screen, id: proposal.record })}</span>{' '}
      <small className="muted">
        {proposal.client ? `${t('activity.who.ai_named', { name: proposal.client.name })} · ` : ''}
        <time dateTime={proposal.created_at}>{new Date(proposal.created_at).toLocaleString(language)}</time>
      </small>{' '}
      <button type="button" onClick={review} disabled={busy}>
        {t('proposal.review')}
      </button>{' '}
      <button type="button" onClick={discard} disabled={busy}>
        {t('proposal.discard')}
      </button>
      {failure ? (
        <span className="panel-failure">
          {failure}
        </span>
      ) : null}
    </li>
  )
}
