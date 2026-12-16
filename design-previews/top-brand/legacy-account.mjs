// Keep the original account area in the historical brand and identity comparisons.
export function legacyAccount(source) {
  const original = `      <div class="user-entry">
        <t-avatar size="small">{{ avatarText }}</t-avatar>
        <div class="user-meta">
          <span class="user-name">{{ loginUser.name }}</span>
          <span class="user-role">{{ roleText }}</span>
        </div>
      </div>`;
  const styles = `.user-entry {
  width: max-content;
  flex: 0 0 auto;
}

.user-meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--td-comp-margin-s);
  line-height: var(--td-line-height-body-medium);
  white-space: nowrap;
}

.user-name {
  color: var(--td-text-color-primary);
  font: var(--td-font-body-medium);
}

.user-role {
  color: var(--td-text-color-placeholder);
  font: var(--td-font-body-small);
  white-space: nowrap;
}
`;
  return source.replace(/      <div class="user-meta">[\s\S]*?\n      <\/div>/, original)
    .replace(/\.admin-layout > \.top-nav \.top-actions \{[\s\S]*?<\/style>/, styles + '</style>');
}
