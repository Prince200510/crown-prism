import type { FileFormat, Locale, ToolCategory, ToolDefinition } from '@crownprism/shared-types';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from './tools';
import { WORKFLOW_TEMPLATES } from './templates';

export { TOOL_CATEGORIES, TOOL_REGISTRY, WORKFLOW_TEMPLATES };

export function getToolById(id: string): ToolDefinition | undefined {
  return TOOL_REGISTRY.find((tool) => tool.id === id);
}

export function getToolBySlug(slug: string): ToolDefinition | undefined {
  const clean = slug.replace(/^\//, '');
  return TOOL_REGISTRY.find((tool) => tool.slug === clean);
}

export function getToolsByCategory(category: ToolCategory): ToolDefinition[] {
  return TOOL_REGISTRY.filter((tool) => tool.category === category);
}

export function getRelatedTools(toolId: string): ToolDefinition[] {
  const current = getToolById(toolId);
  if (!current) return [];
  return current.relatedToolIds
    .map((id) => getToolById(id))
    .filter((item): item is ToolDefinition => item !== undefined);
}

export function searchTools(query: string, locale: Locale = 'en'): ToolDefinition[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return TOOL_REGISTRY;
  return TOOL_REGISTRY.filter((tool) => {
    const haystack = [
      tool.id,
      tool.slug,
      tool.title.en,
      tool.title.hi,
      tool.title[locale],
      tool.description.en,
      tool.description.hi,
      ...tool.inputFormats,
      ...tool.outputFormats,
      ...tool.keywords
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

export function getWorkflowCompatibleTools(): ToolDefinition[] {
  return TOOL_REGISTRY.filter((tool) => tool.workflowCompatible);
}

export function areToolsWorkflowCompatible(sourceToolId: string, nextToolId: string): boolean {
  const source = getToolById(sourceToolId);
  const next = getToolById(nextToolId);
  if (!source || !next) return false;
  return source.outputFormats.some((fmt) => next.inputFormats.includes(fmt));
}

export function getToolsAcceptingFormat(format: FileFormat): ToolDefinition[] {
  return TOOL_REGISTRY.filter((tool) => tool.inputFormats.includes(format));
}

export function getAllToolSlugs(): string[] {
  return TOOL_REGISTRY.map((tool) => tool.slug);
}
