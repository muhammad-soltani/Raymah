<script lang="ts" setup>
const store = useStoreConfig()
</script>

<template>
  <ContentStaticPage slug="about" path="/about">
    <!-- Shown until the About text is written in Admin → Pages. -->
    <div class="prose">
      <p>{{ store.name }} با عشق به دوخت و توجه به جزئیات شکل گرفت. هر کیف، کوله و جعبه‌ای که می‌بینید، با دست و با حوصله دوخته می‌شود.</p>
      <p>برای سفارش اختصاصی یا هر پرسشی، از صفحه <NuxtLink to="/contact">تماس با ما</NuxtLink> پیام بگذارید.</p>
    </div>
  </ContentStaticPage>
</template>
