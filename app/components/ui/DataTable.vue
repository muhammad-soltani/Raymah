<script lang="ts" setup generic="T extends { id: string | number }">
/**
 * Simple table: columns describe headers, `#cell-<key>` slots customize cells.
 * Scrolls horizontally on small screens instead of squashing.
 */
defineProps<{
  columns: { key: string, label: string, class?: string }[]
  rows: T[]
  caption?: string
}>()
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-border bg-surface">
    <table class="w-full min-w-[40rem] text-sm">
      <caption v-if="caption" class="sr-only">{{ caption }}</caption>
      <thead class="border-b border-border bg-surface-muted/60 text-muted">
        <tr>
          <th v-for="col in columns" :key="col.key" scope="col" class="px-4 py-3 text-start font-medium" :class="col.class">
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-border">
        <tr v-for="row in rows" :key="row.id" class="hover:bg-surface-muted/40">
          <td v-for="col in columns" :key="col.key" class="px-4 py-3 align-middle" :class="col.class">
            <slot :name="`cell-${col.key}`" :row="row">
              {{ (row as Record<string, unknown>)[col.key] }}
            </slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
