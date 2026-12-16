<script setup lang="ts">
withDefaults(defineProps<{ size?: number | string }>(), { size: '100%' })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 64 64" role="presentation" aria-hidden="true">
    <defs>
      <linearGradient id="ck-mark-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#7669F6" />
        <stop offset="0.55" stop-color="#5B4BE8" />
        <stop offset="1" stop-color="#3B2EA8" />
      </linearGradient>
      <linearGradient id="ck-mark-coin" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FFE08A" />
        <stop offset="1" stop-color="#D8912F" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="15" fill="url(#ck-mark-bg)" />
    <rect x="16.4" y="32.8" width="31.2" height="11" rx="5.5" fill="#A9621F" />
    <ellipse cx="32" cy="32.8" rx="15.6" ry="5.5" fill="#E5A33B" />
    <rect x="16.4" y="25.3" width="31.2" height="11" rx="5.5" fill="#C5862C" />
    <ellipse cx="32" cy="25.3" rx="15.6" ry="5.5" fill="url(#ck-mark-coin)" />
    <ellipse cx="32" cy="25.3" rx="12.6" ry="4" fill="none" stroke="#FFF0BC" stroke-width="1" opacity="0.9" />
    <path d="M32 27.4 L35.5 28.7 V32.4 C35.5 34.6 34 36.3 32 37.1 C30 36.3 28.5 34.6 28.5 32.4 V28.7 Z" fill="#FFFFFF" />
    <path d="M30.2 32.4 L31.6 33.8 L33.8 31.1" fill="none" stroke="#4B3ECB" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
