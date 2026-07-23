import { PageContainer, PageHeader } from '@/components/ghost-links/page-container'
import type { Metadata } from 'next'
import { PreviewGallery } from './preview-gallery'

export const metadata: Metadata = {
  title: 'Design Preview — Looter',
  description: 'Every major Looter visual state rendered with isolated demo data.',
  robots: { index: false },
}

export default function DesignPreviewPage() {
  return (
    <PageContainer width="wide">
      <PageHeader
        title="Design preview"
        description="All major visual states of the Looter interface, rendered with fabricated demo data and inert handlers."
      />
      <PreviewGallery />
    </PageContainer>
  )
}
