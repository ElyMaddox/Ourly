/**
 * Family shopping list on the phone: same lists and data as the website's
 * Shopping tab. Tap to check off, press and hold to rename, move aisle, or delete.
 */
import {
  SHOPPING_CATEGORIES,
  findDuplicate,
  groupShoppingList,
  parseShoppingInput,
  shoppingListText,
  shoppingSuggestions,
  type ShoppingItem,
} from "@ourly/core";
import {
  PERSONAL_LIST,
  ShoppingNotSetUpError,
  useRealtimeShopping,
  useShoppingList,
  useShoppingMutations,
  type ShoppingListId,
} from "@ourly/data";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import { ActionSheetIOS, Alert, Pressable, ScrollView, Share, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Card, Checkbox, Chip, Divider, Empty, Field, IconButton, Text } from "@/components/ui";
import { useAppData, type AppData } from "@/lib/appData";
import { success, tap } from "@/lib/haptics";
import { useColors } from "@/lib/theme";

const LIST_KEY = "ourly.shoppingList";

export default function Shopping() {
  const app = useAppData();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(LIST_KEY).then(setStored);
  }, []);

  const lists = useMemo(
    () => [...app.families.map((f) => ({ id: f.id, label: f.name })), { id: PERSONAL_LIST, label: "Just me" }],
    [app.families],
  );
  const listId: ShoppingListId | undefined = app.loading
    ? undefined
    : lists.some((l) => l.id === stored)
      ? stored!
      : lists[0]!.id;
  const choose = (id: string) => {
    tap();
    setStored(id);
    void AsyncStorage.setItem(LIST_KEY, id);
  };

  const q = useShoppingList(listId);
  const notSetUp = q.error instanceof ShoppingNotSetUpError;
  useRealtimeShopping(!!listId && !notSetUp);
  const items = q.data ?? [];
  const remaining = items.filter((i) => !i.checked).length;
  const [pulled, setPulled] = useState(false);

  return (
    <Screen
      title="Shopping"
      subtitle={!listId || q.isLoading ? "Loading…" : remaining === 0 ? (items.length ? "All done!" : "Nothing on the list") : `${remaining} to get`}
      action={
        remaining > 0
          ? { icon: "square.and.arrow.up", label: "Share the list", onPress: () => void Share.share({ message: shoppingListText(items) }) }
          : undefined
      }
      onRefresh={async () => {
        setPulled(true);
        await q.refetch();
        setPulled(false);
      }}
      refreshing={pulled && q.isFetching}
    >
      {lists.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {lists.map((l) => (
            <Chip key={l.id} label={l.label} selected={l.id === listId} onPress={() => choose(l.id)} />
          ))}
        </ScrollView>
      )}
      {!app.loading && app.families.length === 0 && (
        <Text tone="muted" size={14}>
          This is your personal list. Create or join a family on the website to share one with everyone at home.
        </Text>
      )}
      {notSetUp ? (
        <Card style={{ padding: 16, gap: 6 }}>
          <Text weight="semibold">Almost ready</Text>
          <Text tone="muted" size={14}>
            The shopping list needs a one-time database update (supabase/migrations/20261210070000_shopping_list.sql). Once
            it's run, pull down to refresh.
          </Text>
        </Card>
      ) : q.error ? (
        <Text tone="danger">{q.error.message}</Text>
      ) : listId && !q.isLoading ? (
        <ShoppingList key={listId} listId={listId} items={items} app={app} shared={listId !== PERSONAL_LIST} />
      ) : null}
    </Screen>
  );
}

function ShoppingList({ listId, items, app, shared }: { listId: ShoppingListId; items: ShoppingItem[]; app: AppData; shared: boolean }) {
  const c = useColors();
  const { add, update, remove } = useShoppingMutations(listId);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [showChecked, setShowChecked] = useState(true);
  const { groups, checked } = useMemo(() => groupShoppingList(items), [items]);
  const fail = (e: unknown) => Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));

  const lastPiece = text.split(/[,;]/).at(-1)?.trim() ?? "";
  const suggestions = useMemo(() => (lastPiece ? shoppingSuggestions(items, lastPiece) : []), [items, lastPiece]);

  function addText(value: string) {
    const drafts = parseShoppingInput(value);
    const fresh = drafts.filter(
      (d, i) => !findDuplicate(items, d.name) && drafts.findIndex((x) => x.name.toLowerCase() === d.name.toLowerCase()) === i,
    );
    const dupes = drafts.filter((d) => findDuplicate(items, d.name)).map((d) => d.name);
    setNotice(dupes.length ? `Already on the list: ${dupes.join(", ")}` : null);
    if (fresh.length) {
      success();
      add.mutate(fresh, { onError: fail });
    }
    setText("");
  }
  function pick(s: string) {
    const head = text.includes(",") ? text.slice(0, text.lastIndexOf(",") + 1) + " " : "";
    addText(head + s);
  }

  const toggle = (i: ShoppingItem) => {
    if (!i.checked) success();
    else tap();
    update.mutate({ id: i.id, changes: { checked: !i.checked } }, { onError: fail });
  };

  function menu(i: ShoppingItem) {
    tap();
    const opts = ["Rename…", "Quantity…", "Move to aisle…", "Delete", "Cancel"];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: i.name, options: opts, destructiveButtonIndex: 3, cancelButtonIndex: 4 },
      (n) => {
        if (n === 0)
          Alert.prompt("Rename", undefined, (v) => v?.trim() && update.mutate({ id: i.id, changes: { name: v.trim() } }, { onError: fail }), "plain-text", i.name);
        else if (n === 1)
          Alert.prompt(
            "Quantity",
            "Like 2, 1 lb, or a dozen. Leave empty for none.",
            (v) => update.mutate({ id: i.id, changes: { quantity: v?.trim() || null } }, { onError: fail }),
            "plain-text",
            i.quantity ?? "",
          );
        else if (n === 2) {
          const aisles = [...SHOPPING_CATEGORIES, "Cancel"];
          ActionSheetIOS.showActionSheetWithOptions({ title: "Aisle", options: aisles, cancelButtonIndex: aisles.length - 1 }, (k) => {
            const cat = SHOPPING_CATEGORIES[k];
            if (cat) update.mutate({ id: i.id, changes: { category: cat } }, { onError: fail });
          });
        } else if (n === 3) remove.mutate([i.id], { onError: fail });
      },
    );
  }

  const row = (i: ShoppingItem, idx: number) => {
    const pending = i.id.startsWith("pending-");
    const checker = shared && i.checked && i.checked_by ? app.people.get(i.checked_by) : undefined;
    return (
      <View key={i.id}>
        {idx > 0 && <Divider />}
        <Pressable
          disabled={pending}
          onPress={() => toggle(i)}
          onLongPress={() => menu(i)}
          accessibilityHint="Tap to check off. Press and hold to edit."
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 12,
            opacity: pending ? 0.5 : 1,
            backgroundColor: pressed ? c.surfaceMuted : "transparent",
          })}
        >
          <Checkbox checked={i.checked} color={c.accent} onPress={() => toggle(i)} label={`${i.checked ? "Uncheck" : "Check off"} ${i.name}`} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              weight={i.checked ? "regular" : "medium"}
              tone={i.checked ? "muted" : "ink"}
              style={i.checked ? { textDecorationLine: "line-through" } : undefined}
              numberOfLines={1}
            >
              {i.name}
              {i.quantity ? <Text tone="muted" size={14}>{`  · ${i.quantity}`}</Text> : null}
            </Text>
            {i.notes ? (
              <Text tone="muted" size={12} numberOfLines={1}>
                {i.notes}
              </Text>
            ) : null}
          </View>
          {checker && (
            <Text tone="muted" size={12}>
              {checker.display_name.split(" ")[0]}
            </Text>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Field
            style={{ flex: 1 }}
            placeholder="milk, 2 lb chicken, bananas"
            value={text}
            onChangeText={(t) => {
              setText(t);
              setNotice(null);
            }}
            onSubmitEditing={() => text.trim() && addText(text)}
            submitBehavior="submit"
            returnKeyType="done"
            autoCorrect={false}
            accessibilityLabel="Add to the shopping list"
          />
          <IconButton icon="plus.circle.fill" label="Add" size={30} onPress={() => text.trim() && addText(text)} />
        </View>
        {suggestions.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
            {suggestions.map((s) => (
              <Chip key={s} label={`+ ${s}`} selected={false} onPress={() => pick(s)} />
            ))}
          </ScrollView>
        )}
        {notice && (
          <Text tone="muted" size={13}>
            {notice}
          </Text>
        )}
      </View>

      {items.length === 0 ? (
        <Empty icon="cart" title="The list is empty" body={'Type several at once, like "milk, 2 lb chicken, bananas".'} />
      ) : (
        groups.map((g) => (
          <View key={g.category}>
            <Text tone="muted" size={13} weight="semibold" style={{ marginBottom: 6 }}>
              {g.icon} {g.category} · {g.items.length}
            </Text>
            <Card>{g.items.map(row)}</Card>
          </View>
        ))
      )}

      {checked.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable onPress={() => setShowChecked((s) => !s)} style={{ flex: 1 }} accessibilityRole="button">
              <Text tone="muted" size={13} weight="semibold">
                {showChecked ? "▾" : "▸"} In the cart · {checked.length}
              </Text>
            </Pressable>
            <Button
              kind="plain"
              title="Clear checked"
              style={{ paddingVertical: 4 }}
              onPress={() => remove.mutate(checked.map((i) => i.id), { onError: fail })}
            />
          </View>
          {showChecked && <Card>{checked.map(row)}</Card>}
        </View>
      )}
    </>
  );
}
