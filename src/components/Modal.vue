<script setup lang="ts">
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from 'reka-ui'
import { X } from '@lucide/vue'

withDefaults(defineProps<{ open: boolean; title: string; description?: string; width?: 'normal' | 'wide' }>(), { description: '', width: 'normal' })
const emit = defineEmits<{ close: [] }>()
function onOpenChange(value: boolean) { if (!value) emit('close') }
</script>

<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="modal-backdrop" />
      <DialogContent class="modal-panel" :class="width === 'wide' ? 'modal-wide' : ''">
        <header class="modal-header">
          <div><DialogTitle class="modal-title">{{ title }}</DialogTitle><DialogDescription v-if="description" class="modal-description">{{ description }}</DialogDescription></div>
          <DialogClose as-child><button type="button" class="icon-button" aria-label="Close dialog"><X :size="19" /></button></DialogClose>
        </header>
        <div class="modal-body"><slot /></div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
