import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill } from '../components/UI';
import { COLORS, FONTS } from '../theme';
import { apiRequest } from '../lib/api';
import { haptics } from '../lib/haptics';
import { AccountInfo } from '../types';

type MarketBank = { id: number; name: string; author: string; category: string; game: string; count: number; owned: boolean; saved: boolean };

export function AccountScreen({
  serverUrl,
  onBack,
  toast,
}: {
  serverUrl: string;
  onBack: () => void;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}) {
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<AccountInfo | null>(null);
  const [banks, setBanks] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [editingBank, setEditingBank] = useState<number | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [market, setMarket] = useState<{ banks: MarketBank[]; next: number | null } | null>(null);
  const [saved, setSaved] = useState<{ id: number; name: string }[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [deletePw, setDeletePw] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ account: AccountInfo | null }>(serverUrl, '/api/account/me');
      setMe(res.account);
      if (res.account) {
        const [b, g] = await Promise.all([
          apiRequest<{ banks: any[]; categories?: string[]; saved?: { id: number; name: string }[] }>(serverUrl, '/api/account/banks'),
          apiRequest<{ groups: any[] }>(serverUrl, '/api/account/groups'),
        ]);
        setBanks(b.banks ?? []);
        setCategories(b.categories ?? []);
        setSaved(b.saved ?? []);
        setGroups(g.groups ?? []);
      }
    } catch (err: any) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [serverUrl]);

  const submitAuth = async () => {
    if (!username.trim() || !password) return;
    setBusy(true);
    try {
      await apiRequest(serverUrl, `/api/account/${mode}`, { username: username.trim(), password });
      setPassword('');
      haptics.success();
      toast(mode === 'login' ? 'تم تسجيل الدخول' : 'تم إنشاء الحساب', 'ok');
      await load();
    } catch (err: any) {
      haptics.error();
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await apiRequest(serverUrl, '/api/account/logout', {}).catch(() => {});
    setMe(null);
    setMarket(null);
    setBanks([]);
    setGroups([]);
    toast('تم تسجيل الخروج', 'ok');
  };

  const loadMarket = async (before?: number, category = filter) => {
    setBusy(true);
    try {
      const page = await apiRequest<{ banks: MarketBank[]; next: number | null; categories: string[] }>(serverUrl,
         `/api/account/market?category=${encodeURIComponent(category)}` + (before ? `&before=${before}` : ''));
      setCategories(page.categories ?? []);
      setFilter(category);
      setMarket((current) => ({ ...page, banks: before ? [...(current?.banks ?? []), ...page.banks] : page.banks }));
    } catch (err: any) { toast(err.message); }
    finally { setBusy(false); }
  };

  const updateMarket = async (path: string, body: { saved: boolean } | { published: boolean; category?: string }) => {
    setBusy(true);
    try {
      await apiRequest(serverUrl, '/api/account/' + path, body);
      setEditingBank(null);
      await load();
      if (market) await loadMarket();
    } catch (err: any) { toast(err.message); }
    finally { setBusy(false); }
  };

  const addCategory = async () => {
    setBusy(true);
    try {
      const { name } = await apiRequest<{ name: string }>(serverUrl, '/api/account/market/categories', { name: newCategory });
      setNewCategory('');
      await loadMarket(undefined, name);
    } catch (err: any) { toast(err.message); }
    finally { setBusy(false); }
  };

  const deleteAccount = () => {
    if (!deletePw) {
      toast('اكتب كلمة السر أول');
      return;
    }
    Alert.alert('حذف الحساب نهائياً', 'متأكد تحذف حسابك وكل بنوكك وصورك وشللك نهائياً؟ لا يمكن التراجع.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'احذف نهائياً',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(serverUrl, '/api/account/delete', { password: deletePw });
            setMarket(null);
            setDeletePw('');
            setShowDelete(false);
            setMe(null);
            haptics.success();
            toast('انحذف حسابك وكل بياناتك', 'ok');
          } catch (err: any) {
            haptics.error();
            toast(err.message);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        <Button size="sm" variant="ghost" icon="arrow-forward" title="رجوع" onPress={onBack} />
        <Text style={styles.brand}>حسابي</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {loading ? (
          <Card style={styles.center}>
            <Text style={styles.muted}>جاري التحميل…</Text>
          </Card>
        ) : !me ? (
          <Card style={{ gap: 12 }}>
            <View style={styles.rowGap}>
              <Button
                title="تسجيل دخول"
                variant={mode === 'login' ? 'primary' : 'default'}
                onPress={() => setMode('login')}
                style={{ flex: 1 }}
              />
              <Button
                title="حساب جديد"
                variant={mode === 'signup' ? 'primary' : 'default'}
                onPress={() => setMode('signup')}
                style={{ flex: 1 }}
              />
            </View>
            <Text style={styles.label}>اسم المستخدم</Text>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              placeholder="مثل: abu_fahad"
              placeholderTextColor={COLORS.muted}
              autoCapitalize="none"
              maxLength={20}
            />
            <Text style={styles.label}>كلمة السر</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="8 أحرف على الأقل"
              placeholderTextColor={COLORS.muted}
              secureTextEntry
            />
            <Button
              title={busy ? 'انتظر…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}
              variant="primary"
              size="lg"
              disabled={busy}
              onPress={submitAuth}
            />
            <Text style={styles.muted}>الحساب اختياري — تقدر تلعب كل الألعاب بدون حساب.</Text>
          </Card>
        ) : (
          <>
            <Card style={styles.center}>
              <Ionicons name="person-circle" size={56} color={COLORS.accent} />
              <Text style={styles.h1}>أهلاً {me.username}</Text>
              <Button size="sm" variant="ghost" title="تسجيل الخروج" icon="log-out-outline" onPress={logout} />
            </Card>

            <Card>
              <Text style={styles.h2}>بنوكي ({banks.length})</Text>
              {banks.length ? (
                banks.map((b) => (
                  <View key={b.id} style={styles.listRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{b.name}</Text>
                      <Button size="sm" variant="ghost" disabled={busy || !b.playable}
                        title={b.published ? `تصنيف البنك · ${b.category ?? 'عام'}` : 'انشر مجانًا في المتجر'}
                        onPress={() => { setEditingBank(editingBank === b.id ? null : b.id); setCategoryName(b.category ?? 'عام'); }} />
                      {editingBank === b.id ? <View>
                        <Text style={styles.label}>اختر تصنيف أو اكتب اسم جديد</Text>
                        <ScrollView horizontal keyboardShouldPersistTaps="handled">
                          {categories.map((name) => <Button key={name} size="sm" title={name} onPress={() => setCategoryName(name)} />)}
                        </ScrollView>
                        <TextInput accessibilityLabel="تصنيف البنك" style={styles.input} value={categoryName} maxLength={40} onChangeText={setCategoryName} />
                        <Button size="sm" title={b.published ? 'احفظ التصنيف' : 'انشر البنك'} disabled={busy || !categoryName.trim()}
                          onPress={() => updateMarket(`banks/${b.id}/publication`, { published: true, category: categoryName })} />
                        {b.published ? <Button size="sm" title="اسحب من المتجر" disabled={busy}
                          onPress={() => updateMarket(`banks/${b.id}/publication`, { published: false })} /> : null}
                      </View> : null}
                    </View>
                    <Pill text={`${b.count} · ${b.playable ? 'جاهز' : 'ناقص'}`} color={b.playable ? COLORS.good : COLORS.muted} />
                  </View>
                ))
              ) : (
                <Text style={styles.muted}>لسا ما عندك بنوك أسئلة خاصة.</Text>
              )}
            </Card>

            <Card>
              <Text style={styles.h2}>متجر البنوك</Text>
              {saved.map((b) => <View key={b.id} style={styles.listRow}>
                <Text style={styles.rowTitle}>{b.name}</Text>
                <Button size="sm" variant="ghost" disabled={busy} title="أزل من مكتبتي"
                  onPress={() => updateMarket(`market/${b.id}/save`, { saved: false })} />
              </View>)}
              <Button size="sm" disabled={busy} title={market ? 'أغلق المتجر' : 'تصفّح البنوك المجانية'}
                onPress={() => market ? setMarket(null) : loadMarket()} />
              {market ? <View>
                <ScrollView horizontal keyboardShouldPersistTaps="handled">
                  {['', ...categories].map((name) => <Button key={name} size="sm" variant={name === filter ? 'primary' : 'ghost'}
                    title={name || 'كل التصنيفات'} disabled={busy} onPress={() => loadMarket(undefined, name)} />)}
                </ScrollView>
                <TextInput style={styles.input} accessibilityLabel="اسم التصنيف الجديد" placeholder="اسم التصنيف الجديد"
                  value={newCategory} maxLength={40} onChangeText={setNewCategory} />
                <Button size="sm" title="أضف تصنيف" disabled={busy || !newCategory.trim()} onPress={addCategory} />
              </View> : null}
              {market?.banks.map((b) => <View key={b.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{b.name}</Text>
                  <Text style={styles.muted}>{b.category} · إعداد {b.author} · {b.count}</Text>
                </View>
                <Button size="sm" disabled={busy || b.owned || b.saved}
                  title={b.owned ? 'من إعدادك' : b.saved ? 'في مكتبتك' : 'أضف لمكتبتي'}
                  onPress={() => updateMarket(`market/${b.id}/save`, { saved: true })} />
              </View>)}
              {market && !market.banks.length ? <Text style={styles.muted}>{filter ? 'ما نُشر أي بنك بهالتصنيف للحين.' : 'ما نُشر أي بنك للحين.'}</Text> : null}
              {market?.next ? <Button size="sm" title="عرض المزيد" disabled={busy} onPress={() => loadMarket(market.next!)} /> : null}
            </Card>

            <Card>
              <Text style={styles.h2}>شللي ({groups.length})</Text>
              {groups.length ? (
                groups.map((g) => (
                  <View key={g.id} style={styles.listRow}>
                    <Text style={styles.rowTitle}>{g.name}</Text>
                    <Pill text={`${g.total ?? 0} سؤال`} />
                  </View>
                ))
              ) : (
                <Text style={styles.muted}>لسا ما عندك شلل محفوظة.</Text>
              )}
            </Card>

            {/* Mandatory Self-Service Account Deletion (Apple & Google Play) */}
            <Card style={{ borderColor: 'rgba(255,93,125,0.4)' }}>
              <Button
                variant="ghost"
                icon="trash-outline"
                title={showDelete ? 'إخفاء حذف الحساب' : 'حذف الحساب'}
                onPress={() => setShowDelete((v) => !v)}
              />
              {showDelete ? (
                <View style={{ gap: 10 }}>
                  <Banner kind="bad" text="حذف الحساب نهائي ويمسح كل بنوكك وصورك وشللك وجلساتك فوراً." />
                  <TextInput
                    style={styles.input}
                    value={deletePw}
                    onChangeText={setDeletePw}
                    placeholder="أكّد كلمة السر"
                    placeholderTextColor={COLORS.muted}
                    secureTextEntry
                  />
                  <Button title="احذف حسابي نهائياً" variant="danger" icon="trash" onPress={deleteAccount} />
                </View>
              ) : null}
            </Card>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brand: { fontFamily: FONTS.extraBold, fontSize: 18, color: COLORS.text },
  scroll: { padding: 16, gap: 14, paddingBottom: 42 },
  center: { alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.text },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  label: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.muted },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  input: {
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontFamily: FONTS.medium,
    fontSize: 16,
    textAlign: 'right',
  },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  rowTitle: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
});
