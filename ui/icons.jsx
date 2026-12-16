// The handful of glyphs Outfall uses, drawn to match Jira's 16/24 px icon weight.
const paths = {
  info: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  warning: 'M12.9 3.5a1 1 0 00-1.8 0l-8.6 15A1 1 0 003.4 20h17.2a1 1 0 00.9-1.5l-8.6-15zM13 17h-2v-2h2v2zm0-4h-2V8h2v5z',
  error: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
  success: 'M12 2a10 10 0 100 20 10 10 0 000-20zm-1.4 14.2L6.3 12l1.4-1.4 2.9 2.8 5.7-5.6 1.4 1.4-7.1 7z',
  close: 'M17.3 5.3L12 10.6 6.7 5.3 5.3 6.7l5.3 5.3-5.3 5.3 1.4 1.4 5.3-5.3 5.3 5.3 1.4-1.4-5.3-5.3 5.3-5.3z',
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
};

/** @param {{ name: keyof typeof paths, size?: number, label?: string, class?: string }} props */
export function Icon({ name, size = 24, label, class: cls }) {
  return (
    <svg class={cls} width={size} height={size} viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'} fill="currentColor">
      <path d={paths[name]} />
    </svg>
  );
}

/** Section message in Jira's style. */
export function Message({ tone = 'info', title, children, actions }) {
  const icon = tone === 'warning' ? 'warning' : tone === 'danger' ? 'error' : tone === 'success' ? 'success' : 'info';
  const color = tone === 'warning' ? 'var(--o-warning)' : tone === 'danger' ? 'var(--o-danger)' : tone === 'success' ? 'var(--o-success)' : 'var(--o-info)';
  return (
    <section class={`msg msg-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <span style={{ color }}><Icon name={icon} /></span>
      <div>
        {title && <p class="msg-title">{title}</p>}
        <div class="msg-body">{children}</div>
        {actions && <div class="actions">{actions}</div>}
      </div>
    </section>
  );
}
