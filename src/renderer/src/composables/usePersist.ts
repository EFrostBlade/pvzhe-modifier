/**
 * 持久化 Composable
 * 基于 localStorage，提供 persistRef / persistReactive 工厂函数。
 * 所有 key 自动加 `app:` 前缀，避免与其他 localStorage 条目冲突。
 */
import { ref, reactive, watch, type Ref } from 'vue'

const PREFIX = 'app:'

/** 读取 localStorage，解析为 T；失败返回 defaultValue */
function load<T>(key: string, defaultValue: T): T {
    try {
        const raw = localStorage.getItem(PREFIX + key)
        if (raw === null) return defaultValue
        return JSON.parse(raw) as T
    } catch {
        return defaultValue
    }
}

/** 将值写入 localStorage */
function save(key: string, value: unknown): void {
    try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
        // 容量不足等异常静默忽略
    }
}

/**
 * 创建一个自动持久化的 Ref。
 * 初始值从 localStorage 加载，每次变更自动写回。
 *
 * @param key         存储键（不含前缀）
 * @param defaultValue 默认值（localStorage 无条目时使用）
 */
export function persistRef<T>(key: string, defaultValue: T): Ref<T> {
    const r = ref<T>(load(key, defaultValue)) as Ref<T>
    watch(r, (val) => save(key, val), { deep: true })
    return r
}

/**
 * 创建一个自动持久化的 reactive 对象。
 * 整体序列化为一条 localStorage 条目。
 *
 * @param key         存储键（不含前缀）
 * @param defaultValue 默认对象
 */
export function persistReactive<T extends object>(key: string, defaultValue: T): T {
    const stored = load<T>(key, defaultValue)
    // 合并保证新增字段有默认值
    const merged = Object.assign({}, defaultValue, stored)
    const r = reactive<T>(merged)
    watch(() => ({ ...r }), (val) => save(key, val), { deep: true })
    return r as T
}
