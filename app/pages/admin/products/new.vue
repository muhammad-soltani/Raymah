<script lang="ts" setup>
import type { AdminProduct } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'محصول جدید', robots: 'noindex' })

function onSaved(product: AdminProduct) {
  navigateTo(`/admin/products/${product.id}`, { replace: true })
}
</script>

<template>
  <div>
    <AdminPageHeader title="محصول جدید" back="/admin/products" />
    <AdminProductEditor @saved="onSaved" />
  </div>
</template>
