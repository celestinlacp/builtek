import { MetadataRoute } from 'next'
import { POSTS } from './(marketing)/blog/posts'

export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://builtek.app'
  const now = new Date()

  const blogEntries = POSTS.map(post => ({
    url: `${base}/blog/${post.slug}`,
    lastModified: now,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }))

  return [
    { url: base, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${base}/sobre-builtek`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    // Blog
    { url: `${base}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    ...blogEntries,
    // Comparaciones
    { url: `${base}/vs/procore`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/vs/autodesk-build`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/vs/fieldwire`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/vs/constructora360`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    // Módulos
    { url: `${base}/modulo/control-documental`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/modulo/bitacora`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    // Por rol
    { url: `${base}/para/constructoras`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/para/directores`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/para/residentes`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/para/supervisores`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    // Contacto
    { url: `${base}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ]
}
