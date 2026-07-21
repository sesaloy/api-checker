import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EndpointProfile, StorageMode } from '../storage/types';

export function SavedEndpointsPanel({
  endpoints,
  mode,
  selectedId,
  onDelete,
  onLoad,
}: {
  endpoints: EndpointProfile[];
  mode: StorageMode;
  selectedId: string | null;
  onDelete: (id: string) => void;
  onLoad: (id: string) => void;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>已保存端点</Text>
          <Text style={styles.mode}>
            {mode === 'native-secure' ? '支持保存多个端点，访问密钥进入系统安全存储' : '支持多个端点，网页预览仅在当前会话保留'}
          </Text>
        </View>
        <Text style={styles.count}>{endpoints.length}</Text>
      </View>

      {endpoints.length === 0 ? (
        <Text style={styles.empty}>保存配置后可快速载入，并记录该端点的历史报告。</Text>
      ) : (
        endpoints.map((endpoint) => {
          const selected = endpoint.id === selectedId;
          return (
            <View key={endpoint.id} style={[styles.item, selected && styles.itemSelected]}>
              <Pressable onPress={() => onLoad(endpoint.id)} style={styles.itemCopy}>
                <Text style={styles.itemName}>{endpoint.name}</Text>
                <Text numberOfLines={1} style={styles.itemMeta}>
                  {endpoint.protocol === 'openai' ? 'OpenAI' : 'Anthropic'} · {endpoint.model}
                </Text>
                <Text numberOfLines={1} style={styles.itemUrl}>{endpoint.baseUrl}</Text>
              </Pressable>
              <Pressable onPress={() => onDelete(endpoint.id)} style={styles.deleteButton}>
                <Text style={styles.deleteText}>删除</Text>
              </Pressable>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#0c1511',
    borderColor: '#1b2c24',
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 14,
    marginTop: 14,
    padding: 18,
  },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: '#effbf5', fontSize: 17, fontWeight: '800' },
  mode: { color: '#71867b', fontSize: 10, marginTop: 4 },
  count: { color: '#74f0bd', fontSize: 20, fontWeight: '900' },
  empty: { color: '#7e9187', fontSize: 12, lineHeight: 18, marginTop: 14 },
  item: {
    alignItems: 'center',
    backgroundColor: '#101d17',
    borderColor: '#21352b',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 10,
    padding: 12,
  },
  itemSelected: { borderColor: '#63dca9', backgroundColor: '#10261b' },
  itemCopy: { flex: 1 },
  itemName: { color: '#edf9f3', fontSize: 13, fontWeight: '800' },
  itemMeta: { color: '#93a69d', fontSize: 11, marginTop: 4 },
  itemUrl: { color: '#687c72', fontSize: 10, marginTop: 3 },
  deleteButton: { backgroundColor: '#2c1c1a', borderRadius: 10, marginLeft: 10, paddingHorizontal: 10, paddingVertical: 8 },
  deleteText: { color: '#ed978e', fontSize: 10, fontWeight: '800' },
});
