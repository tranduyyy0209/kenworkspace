const API = "/api/writing/topics";

export type WritingTopic = {
  id: string;
  name: string;
  isPublic: boolean;
  createdAt: string;
};

export type WritingPrompt = {
  id: string;
  topicId: string;
  task: 1 | 2;
  promptText: string;
  imageUrl: string | null;
  sortOrder: number;
  createdAt: string;
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || res.statusText);
  }
  return res.json() as Promise<T>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || res.statusText);
  }
  return res.json() as Promise<T>;
}

async function patchJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || res.statusText);
  }
}

async function deleteReq(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || res.statusText);
  }
}

function mapTopic(r: {
  id: string;
  name: string;
  is_public?: boolean;
  isPublic?: boolean;
  created_at?: string;
  createdAt?: string;
}): WritingTopic {
  return {
    id: r.id,
    name: r.name,
    isPublic: r.isPublic ?? r.is_public !== false,
    createdAt: r.createdAt ?? r.created_at ?? "",
  };
}

function mapPrompt(r: {
  id: string;
  topic_id?: string;
  topicId?: string;
  task: number;
  prompt_text?: string;
  promptText?: string;
  image_url?: string | null;
  imageUrl?: string | null;
  sort_order?: number;
  sortOrder?: number;
  created_at?: string;
  createdAt?: string;
}): WritingPrompt {
  return {
    id: r.id,
    topicId: r.topicId ?? r.topic_id ?? "",
    task: r.task === 2 ? 2 : 1,
    promptText: r.promptText ?? r.prompt_text ?? "",
    imageUrl: r.imageUrl ?? r.image_url ?? null,
    sortOrder: r.sortOrder ?? r.sort_order ?? 0,
    createdAt: r.createdAt ?? r.created_at ?? "",
  };
}

export async function getWritingTopics(): Promise<WritingTopic[]> {
  const data = await getJson<
    {
      id: string;
      name: string;
      is_public: boolean;
      created_at: string;
    }[]
  >(API);
  return data.map(mapTopic);
}

export async function addWritingTopic(name: string): Promise<WritingTopic> {
  const r = await postJson<{
    id: string;
    name: string;
    is_public: boolean;
    created_at: string;
  }>(API, { name });
  return mapTopic(r);
}

export async function updateWritingTopic(
  id: string,
  updates: { name?: string; isPublic?: boolean },
): Promise<void> {
  await patchJson(`${API}/${encodeURIComponent(id)}`, updates);
}

export async function deleteWritingTopic(id: string): Promise<void> {
  await deleteReq(`${API}/${encodeURIComponent(id)}`);
}

export async function getWritingPrompts(topicId: string): Promise<WritingPrompt[]> {
  const data = await getJson<
    {
      id: string;
      topic_id: string;
      task: number;
      prompt_text: string;
      image_url: string | null;
      sort_order: number;
      created_at: string;
    }[]
  >(`${API}/${encodeURIComponent(topicId)}/prompts`);
  return data.map(mapPrompt);
}

export async function addWritingPrompt(
  topicId: string,
  task: 1 | 2,
  promptText: string,
  imageUrl?: string | null,
): Promise<WritingPrompt> {
  const r = await postJson<{
    id: string;
    topic_id: string;
    task: number;
    prompt_text: string;
    image_url: string | null;
    sort_order: number;
    created_at: string;
  }>(`${API}/${encodeURIComponent(topicId)}/prompts`, {
    task,
    promptText,
    imageUrl: imageUrl ?? null,
  });
  return mapPrompt(r);
}

export async function updateWritingPrompt(
  topicId: string,
  promptId: string,
  updates: { promptText?: string; imageUrl?: string | null },
): Promise<void> {
  await patchJson(
    `${API}/${encodeURIComponent(topicId)}/prompts/${encodeURIComponent(promptId)}`,
    updates,
  );
}

export async function deleteWritingPrompt(
  topicId: string,
  promptId: string,
): Promise<void> {
  await deleteReq(
    `${API}/${encodeURIComponent(topicId)}/prompts/${encodeURIComponent(promptId)}`,
  );
}

export async function addWritingPromptsBulk(
  topicId: string,
  items: { task: 1 | 2; promptText: string; imageUrl?: string | null }[],
): Promise<number> {
  let count = 0;
  for (const item of items) {
    const trimmed = item.promptText.trim();
    if (!trimmed) continue;
    await addWritingPrompt(
      topicId,
      item.task,
      trimmed,
      item.task === 1 ? (item.imageUrl ?? null) : null,
    );
    count += 1;
  }
  return count;
}
