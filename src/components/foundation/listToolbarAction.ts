import type { Component, ComputedRef, InjectionKey } from 'vue';

// A page can supply a right-hand action to either its list or a nested sheet toolbar.
export const listToolbarAction: InjectionKey<ComputedRef<Component | undefined>> = Symbol('listToolbarAction');
