<template>
  <button type="button" class="copy-icon-button">
    <svg
      width="10"
      height="10"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M4 16a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3" />
      <rect x="4" y="4" width="15" height="15" rx="3" />
      <path d="M8 9h7m-7 4h5" />
    </svg>
  </button>
</template>

<style scoped>
.copy-icon-button {
  display: inline-flex;
  vertical-align: middle;
  margin-inline-start: 0.25em;
  padding: 0;
  border: 0;
  background: none;
  color: var(--td-text-color-placeholder);
  font: inherit;
  cursor: pointer;
}
</style>
