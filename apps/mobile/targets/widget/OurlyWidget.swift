import SwiftUI
import WidgetKit

// MARK: - Data the app writes (see packages/core/src/widget.ts and src/lib/widget.ts)

private let appGroup = "group.com.elymaddox.ourly"
private let storageKey = "dueToday"

struct WidgetTodo: Codable, Hashable {
  let id: String
  let title: String
  let color: String
  let done: Bool
  let time: String
  let subtasks: Int
}

struct WidgetDay: Codable {
  let date: String
  let todos: [WidgetTodo]
}

struct WidgetTheme: Codable {
  let bg: String
  let surface: String
  let ink: String
  let inkMuted: String
  let accent: String
  let line: String
  let dark: Bool
}

struct WidgetPayload: Codable {
  let version: Int
  let updatedAt: String
  let timeZone: String
  let days: [WidgetDay]
  let theme: WidgetTheme?
}

private func loadPayload() -> WidgetPayload? {
  guard let text = UserDefaults(suiteName: appGroup)?.string(forKey: storageKey),
        let data = text.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(WidgetPayload.self, from: data)
}

/// "YYYY-MM-DD" for `date` in the profile's time zone, matching the app's dateKey().
private func dayKey(_ date: Date, _ tz: TimeZone) -> String {
  var cal = Calendar(identifier: .gregorian)
  cal.timeZone = tz
  let c = cal.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

// MARK: - Timeline

struct DueTodayEntry: TimelineEntry {
  let date: Date
  let todos: [WidgetTodo]
  /// False when the app hasn't written data yet (or you're signed out).
  let hasData: Bool
  /// False when we've run past the days the app wrote; open the app to refresh.
  let fresh: Bool
  let theme: WidgetTheme?
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> DueTodayEntry {
    DueTodayEntry(
      date: .now,
      todos: [
        WidgetTodo(id: "1", title: "Pay the water bill", color: "#dc2626", done: false, time: "5:00 PM", subtasks: 0),
        WidgetTodo(id: "2", title: "Pick up groceries", color: "#ca8a04", done: false, time: "", subtasks: 3),
        WidgetTodo(id: "3", title: "Call the dentist", color: "#2563eb", done: true, time: "", subtasks: 0),
      ],
      hasData: true, fresh: true, theme: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (DueTodayEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : entries(from: .now).first!)
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<DueTodayEntry>) -> Void) {
    // One entry now and one at each coming midnight, so the list rolls over on its own.
    completion(Timeline(entries: entries(from: .now), policy: .atEnd))
  }

  private func entries(from now: Date) -> [DueTodayEntry] {
    guard let payload = loadPayload() else {
      return [DueTodayEntry(date: now, todos: [], hasData: false, fresh: true, theme: nil)]
    }
    let tz = TimeZone(identifier: payload.timeZone) ?? .current
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = tz
    var out: [DueTodayEntry] = []
    var at = now
    for _ in 0..<max(payload.days.count, 1) {
      let key = dayKey(at, tz)
      if let day = payload.days.first(where: { $0.date == key }) {
        out.append(DueTodayEntry(date: at, todos: day.todos, hasData: true, fresh: true, theme: payload.theme))
      } else {
        out.append(DueTodayEntry(date: at, todos: [], hasData: true, fresh: false, theme: payload.theme))
        break
      }
      guard let next = cal.nextDate(after: at, matching: DateComponents(hour: 0, minute: 0), matchingPolicy: .nextTime) else { break }
      at = next
    }
    return out
  }
}

// MARK: - Views

extension Color {
  init(hex: String) {
    var value: UInt64 = 0
    Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&value)
    self.init(
      .sRGB,
      red: Double((value >> 16) & 0xff) / 255,
      green: Double((value >> 8) & 0xff) / 255,
      blue: Double(value & 0xff) / 255)
  }
}

struct TodoLine: View {
  let todo: WidgetTodo
  let ink: Color
  let muted: Color
  let compact: Bool

  var body: some View {
    HStack(spacing: 8) {
      Image(systemName: todo.done ? "checkmark.circle.fill" : "circle")
        .font(.system(size: compact ? 13 : 15, weight: .semibold))
        .foregroundStyle(Color(hex: todo.color))
      Text(todo.title)
        .font(.system(size: compact ? 13 : 14, weight: todo.done ? .regular : .medium))
        .foregroundStyle(todo.done ? muted : ink)
        .strikethrough(todo.done, color: muted)
        .lineLimit(1)
      Spacer(minLength: 4)
      if !todo.time.isEmpty && !compact {
        Text(todo.time)
          .font(.system(size: 12, weight: .medium).monospacedDigit())
          .foregroundStyle(muted)
      }
    }
  }
}

struct DueTodayView: View {
  @Environment(\.widgetFamily) var family
  let entry: DueTodayEntry

  private var maxRows: Int {
    switch family {
    case .systemSmall: return 4
    case .systemMedium: return 4
    case .systemLarge: return 10
    case .accessoryRectangular: return 2
    default: return 4
    }
  }

  var body: some View {
    let ink = entry.theme.map { Color(hex: $0.ink) } ?? .primary
    let muted = entry.theme.map { Color(hex: $0.inkMuted) } ?? .secondary
    let accent = entry.theme.map { Color(hex: $0.accent) } ?? .accentColor
    let open = entry.todos.filter { !$0.done }.count
    let shown = Array(entry.todos.prefix(maxRows))

    if family == .accessoryRectangular {
      VStack(alignment: .leading, spacing: 2) {
        Text(open == 0 ? "All done today" : "\(open) due today").font(.headline).widgetAccentable()
        ForEach(entry.todos.filter { !$0.done }.prefix(2), id: \.self) { t in
          Text(t.title).font(.caption).lineLimit(1)
        }
      }
    } else {
      VStack(alignment: .leading, spacing: family == .systemSmall ? 5 : 7) {
        HStack(alignment: .firstTextBaseline) {
          Text("Due today")
            .font(.system(size: 15, weight: .bold, design: .rounded))
            .foregroundStyle(accent)
          Spacer()
          if entry.hasData && entry.fresh && open > 0 {
            Text("\(open)")
              .font(.system(size: 15, weight: .bold, design: .rounded).monospacedDigit())
              .foregroundStyle(accent)
          }
        }
        if !entry.hasData {
          Spacer()
          Text("Open Ourly and sign in to see your to-dos here.")
            .font(.system(size: 13)).foregroundStyle(muted)
          Spacer()
        } else if !entry.fresh {
          Spacer()
          Text("Open Ourly to refresh.")
            .font(.system(size: 13)).foregroundStyle(muted)
          Spacer()
        } else if entry.todos.isEmpty {
          Spacer()
          HStack(spacing: 6) {
            Image(systemName: "checkmark.seal.fill").foregroundStyle(accent)
            Text("Nothing due today").font(.system(size: 14, weight: .medium)).foregroundStyle(ink)
          }
          Spacer()
        } else {
          ForEach(shown, id: \.self) { t in
            TodoLine(todo: t, ink: ink, muted: muted, compact: family == .systemSmall)
          }
          if entry.todos.count > shown.count {
            Text("+\(entry.todos.count - shown.count) more")
              .font(.system(size: 12, weight: .medium)).foregroundStyle(muted)
          }
          Spacer(minLength: 0)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

struct OurlyDueTodayWidget: Widget {
  let kind = "OurlyDueToday"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      DueTodayView(entry: entry)
        .containerBackground(for: .widget) {
          if let bg = entry.theme?.surface { Color(hex: bg) } else { Color(uiColor: .systemBackground) }
        }
        .widgetURL(URL(string: "ourly:///"))
    }
    .configurationDisplayName("Due today")
    .description("To-dos due or scheduled today.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular])
  }
}

@main
struct OurlyWidgets: WidgetBundle {
  var body: some Widget {
    OurlyDueTodayWidget()
  }
}
