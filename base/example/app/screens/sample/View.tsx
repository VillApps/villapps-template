import { useMemo, useState } from 'react'
import { Button, Chip, Empty, LongList, Steps, useI18n, useT, type ViewProps } from '@villapps/base'

const ROWS = [
  { name: 'Ana', status: 'open', total: 12 },
  { name: 'Beto', status: 'done', total: 8 },
  { name: 'Carla', status: 'open', total: 21 },
  { name: 'Diego', status: 'open', total: 5 },
  { name: 'Elena', status: 'done', total: 17 },
  { name: 'Fabio', status: 'open', total: 3 },
  { name: 'Gina', status: 'done', total: 9 },
  { name: 'Hugo', status: 'open', total: 14 },
]

const STATUSES = ['open', 'done', 'late']

// 5,000 records for the long list: what a real app reaches and what the probe scrolls end to end.
const MANY = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, status: STATUSES[i % STATUSES.length]!, total: (i * 37) % 100 }))

/**
 * The sample screen: a compact work screen made only with the base's classes, its named measures and its ready-made
 * pieces (no measure of its own). The headless probe measures it and its images are the look the base promises.
 */
export default function Sample({ screen }: ViewProps) {
  const { text } = useI18n()
  const t = useT()
  const [search, setSearch] = useState('')
  const [statuses, setStatuses] = useState<string[]>(['open', 'done'])
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [finished, setFinished] = useState<string | null>(null)
  const toggle = (status: string) => setStatuses((now) => (now.includes(status) ? now.filter((s) => s !== status) : [...now, status]))
  const shown = ROWS.filter((row) => statuses.includes(row.status) && row.name.toLowerCase().includes(search.trim().toLowerCase()))
  const steps = useMemo(
    () => [
      {
        title: t('example.sample_step_name'),
        canContinue: name.trim() !== '',
        content: (
          <div className="field">
            <label htmlFor="sample-step-name">{t('example.sample_name')}</label>
            <input id="sample-step-name" className="control" type="text" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        ),
      },
      {
        title: t('example.sample_step_amount'),
        canContinue: amount !== '',
        content: (
          <div className="field">
            <label htmlFor="sample-step-amount">{t('example.sample_amount')}</label>
            <input id="sample-step-amount" className="control" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        ),
      },
      {
        title: t('example.sample_step_check'),
        content: (
          <p>
            {name} · {amount}
          </p>
        ),
      },
    ],
    [t, name, amount],
  )

  return (
    <div className="sample">
      <header className="screen-header">
        <div>
          <h1>{text(screen.title)}</h1>
          {screen.description ? <p className="muted">{text(screen.description)}</p> : null}
        </div>
      </header>
      <div className="list-tools">
        <Button>{t('example.sample_normal')}</Button>
        <Button kind="danger">{t('example.sample_danger')}</Button>
      </div>
      <div className="field">
        <label htmlFor="sample-name">{t('example.sample_name')}</label>
        <input id="sample-name" className="control" type="text" defaultValue="Ana" />
      </div>
      <div className="field">
        <label htmlFor="sample-amount">{t('example.sample_amount')}</label>
        <input id="sample-amount" className="control" type="number" defaultValue={12} />
      </div>
      <div className="field">
        <label htmlFor="sample-date">{t('example.sample_date')}</label>
        <input id="sample-date" className="control" type="date" defaultValue="2026-12-10" />
      </div>
      <div className="field">
        <label htmlFor="sample-status">{t('example.sample_status')}</label>
        <select id="sample-status" className="control" defaultValue="open">
          {STATUSES.map((key) => (
            <option key={key} value={key}>
              {t(`example.sample_${key}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="list-tools">
        <input
          className="control search"
          type="search"
          value={search}
          placeholder={t('list.search')}
          aria-label={t('list.search')}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div role="group" aria-label={t('example.sample_chips')}>
        {STATUSES.map((key) => (
          <Chip key={key} selected={statuses.includes(key)} onSelect={() => toggle(key)}>
            {t(`example.sample_${key}`)}
          </Chip>
        ))}
      </div>
      <div role="group" aria-label={t('example.sample_filters')}>
        {statuses.map((key) => (
          <Chip key={key} onRemove={() => toggle(key)}>
            {t(`example.sample_${key}`)}
          </Chip>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty title={t('example.sample_empty')} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('example.sample_name')}</th>
                <th>{t('example.sample_status')}</th>
                <th>{t('example.sample_amount')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>
                    <Chip>{t(`example.sample_${row.status}`)}</Chip>
                  </td>
                  <td className="cell-number">{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>{t('example.sample_card')}</h2>
      <div className="table-wrap">
        <table aria-label={t('example.sample_card')}>
          <tbody>
            <tr>
              <th scope="row">{t('example.sample_name')}</th>
              <td>Ana</td>
            </tr>
            <tr>
              <th scope="row">{t('example.sample_status')}</th>
              <td>{t('example.sample_open')}</td>
            </tr>
            <tr>
              <th scope="row">{t('example.sample_amount')}</th>
              <td className="cell-number">12</td>
            </tr>
            <tr>
              <th scope="row">{t('example.sample_date')}</th>
              <td>2026-12-10</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h2>{t('example.sample_new')}</h2>
      {finished ? <p role="status">{finished}</p> : null}
      <Steps steps={steps} onFinish={() => setFinished(t('example.sample_finished', { name, amount }))} />
      <h2>{t('example.sample_all')}</h2>
      <LongList
        items={MANY}
        rowKey={(row) => row.id}
        label={t('example.sample_all')}
        renderRow={(row) => (
          <>
            {t('example.sample_row', { n: row.id })} · {t(`example.sample_${row.status}`)} · {row.total}
          </>
        )}
      />
      <h2>{t('example.sample_files')}</h2>
      <Empty title={t('example.sample_no_files')} action={<Button>{t('example.sample_add_file')}</Button>} />
    </div>
  )
}
