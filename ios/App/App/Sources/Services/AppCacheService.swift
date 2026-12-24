import Foundation
import SwiftUI
import UIKit
import CryptoKit
import AVFoundation
import ImageIO

struct MenuSnapshot: Codable {
    var items: [MenuItem]
    var categories: [MenuCategory]
    var savedAt: Date
}

private final class ThreadSafeImageMemoryCache: @unchecked Sendable {
    private let cache: NSCache<NSString, UIImage> = {
        let c = NSCache<NSString, UIImage>()
        c.countLimit = 350
        c.totalCostLimit = 64 * 1024 * 1024
        return c
    }()

    func image(for key: String) -> UIImage? {
        cache.object(forKey: key as NSString)
    }

    func setImage(_ image: UIImage, for key: String) {
        let pixels = Int(image.size.width * image.scale * image.size.height * image.scale)
        cache.setObject(image, forKey: key as NSString, cost: max(1, pixels * 4))
    }

    func removeAll() {
        cache.removeAllObjects()
    }
}

private enum ImageDownsampler {
    static func thumbnail(from data: Data, maxPixelSize: CGFloat = 360) -> UIImage? {
        let cfData = data as CFData
        guard let source = CGImageSourceCreateWithData(cfData, nil) else {
            return UIImage(data: data)
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
        ]
        if let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
            return UIImage(cgImage: cgImage)
        }
        return UIImage(data: data)
    }
}

private actor MenuImageDiskLoader {
    private let directory: URL
    private let memoryCache: ThreadSafeImageMemoryCache
    private let session: URLSession
    private var inFlight: [String: Task<UIImage?, Never>] = [:]

    init(directory: URL, memoryCache: ThreadSafeImageMemoryCache) {
        self.directory = directory
        self.memoryCache = memoryCache

        let config = URLSessionConfiguration.default
        config.urlCache = URLCache.shared
        config.requestCachePolicy = .returnCacheDataElseLoad
        config.timeoutIntervalForRequest = 20
        self.session = URLSession(configuration: config)

        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    func ensureDirectory() {
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    func loadImage(from urlString: String) async -> UIImage? {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let url = URL(string: trimmed) else { return nil }

        let key = Self.cacheKey(for: trimmed)
        if let cached = memoryCache.image(for: key) {
            return cached
        }

        if let existing = inFlight[key] {
            return await existing.value
        }

        let dir = self.directory
        let mem = self.memoryCache
        let sess = self.session

        let task = Task<UIImage?, Never> {
            let fileURL = dir.appendingPathComponent("\(key).img")
            if let diskData = try? Data(contentsOf: fileURL),
               let img = ImageDownsampler.thumbnail(from: diskData) {
                mem.setImage(img, for: key)
                return img
            }

            guard let (data, response) = try? await sess.data(from: url),
                  let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode),
                  let img = ImageDownsampler.thumbnail(from: data) else {
                return nil
            }

            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try? data.write(to: fileURL, options: [.atomic])
            mem.setImage(img, for: key)
            return img
        }

        inFlight[key] = task
        let result = await task.value
        inFlight[key] = nil
        return result
    }

    func prefetch(urls: [String]) async {
        let unique = Array(Set(urls.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }))
        guard !unique.isEmpty else { return }

        let maxConcurrent = 4
        var index = 0
        await withTaskGroup(of: Void.self) { group in
            while index < min(maxConcurrent, unique.count) {
                let nextURL = unique[index]
                index += 1
                group.addTask { _ = await self.loadImage(from: nextURL) }
            }
            while await group.next() != nil, index < unique.count {
                let nextURL = unique[index]
                index += 1
                group.addTask { _ = await self.loadImage(from: nextURL) }
            }
        }
    }

    func clearDisk() {
        inFlight.values.forEach { $0.cancel() }
        inFlight.removeAll()
        try? FileManager.default.removeItem(at: directory)
        ensureDirectory()
    }

    static func cacheKey(for urlString: String) -> String {
        let digest = SHA256.hash(data: Data(urlString.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }
}

@MainActor
@Observable
final class AppCacheService {
    static let shared = AppCacheService()

    var cachedImagesCount: Int = 0
    var cachedBytes: Int64 = 0
    var mediaPrewarmed = false
    var lastSyncedAt: Date?

    private let rootDirectory: URL
    private let imagesDirectory: URL
    private let menuSnapshotURL: URL
    private let memoryCache = ThreadSafeImageMemoryCache()
    private let loader: MenuImageDiskLoader
    private var didPrewarm = false
    private var statsTask: Task<Void, Never>?

    private init() {
        let cachesBase = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let root = cachesBase.appendingPathComponent("DigidineCache", isDirectory: true)
        let images = root.appendingPathComponent("MenuImages", isDirectory: true)
        self.rootDirectory = root
        self.imagesDirectory = images
        self.menuSnapshotURL = root.appendingPathComponent("menu_snapshot.json")
        self.loader = MenuImageDiskLoader(directory: images, memoryCache: memoryCache)

        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: images, withIntermediateDirectories: true)

        NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.purgeInMemoryCaches()
            }
        }
        refreshStats()
    }

    func purgeInMemoryCaches() {
        memoryCache.removeAll()
        URLCache.shared.removeAllCachedResponses()
    }

    static func configureSharedURLCache() {
        let memoryCapacity = 32 * 1024 * 1024
        let diskCapacity = 150 * 1024 * 1024
        URLCache.shared = URLCache(memoryCapacity: memoryCapacity, diskCapacity: diskCapacity)
    }

    var formattedCacheSize: String {
        ByteCountFormatter.string(fromByteCount: cachedBytes, countStyle: .file)
    }

    // MARK: - Menu Snapshot

    func loadMenuSnapshot() -> MenuSnapshot? {
        guard let data = try? Data(contentsOf: menuSnapshotURL),
              let snapshot = try? JSONDecoder().decode(MenuSnapshot.self, from: data) else {
            return nil
        }
        lastSyncedAt = snapshot.savedAt
        return snapshot
    }

    func saveMenuSnapshot(items: [MenuItem], categories: [MenuCategory]) {
        let snapshot = MenuSnapshot(items: items, categories: categories, savedAt: Date())
        lastSyncedAt = snapshot.savedAt
        let url = menuSnapshotURL
        let root = rootDirectory
        Task.detached(priority: .utility) {
            try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            if let data = try? JSONEncoder().encode(snapshot) {
                try? data.write(to: url, options: [.atomic])
            }
            await MainActor.run {
                AppCacheService.shared.refreshStats()
            }
        }
    }

    // MARK: - Menu Images

    nonisolated func memoryCachedImage(for urlString: String?) -> UIImage? {
        guard let trimmed = urlString?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty else {
            return nil
        }
        let key = MenuImageDiskLoader.cacheKey(for: trimmed)
        return memoryCache.image(for: key)
    }

    func image(for urlString: String?) async -> UIImage? {
        guard let trimmed = urlString?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty else {
            return nil
        }
        let img = await loader.loadImage(from: trimmed)
        scheduleStatsRefresh()
        return img
    }

    func prefetchMenuImages(for items: [MenuItem]) {
        let urls = items.compactMap(\.imageUrl)
        guard !urls.isEmpty else { return }
        let imageLoader = loader
        Task.detached(priority: .utility) {
            await imageLoader.prefetch(urls: urls)
            await MainActor.run {
                AppCacheService.shared.refreshStats()
            }
        }
    }

    // MARK: - Bundled Media & Animation Prewarm

    func prewarmBundledMedia() {
        guard !didPrewarm else { return }
        didPrewarm = true
        Task.detached(priority: .utility) {
            let bundledImages: [(String, String)] = [
                ("digidine-3d-filled", "webp"),
                ("digidine-3d-unfilled", "webp"),
                ("digitize-3d", "webp"),
                ("settled-banner-poster", "jpg"),
                ("login-bg-portrait-poster", "jpg"),
                ("login-bg-landscape-poster", "jpg")
            ]
            for (name, ext) in bundledImages {
                _ = BundleMedia.image(named: name, ext: ext)
            }

            let videoNames = ["settled-banner", "login-bg-portrait", "login-bg-landscape"]
            for name in videoNames {
                if let asset = BundleMedia.videoAsset(named: name) {
                    _ = try? await asset.load(.isPlayable, .tracks)
                }
            }

            await MainActor.run {
                AppCacheService.shared.mediaPrewarmed = true
            }
        }
    }

    // MARK: - Stats & Cleanup

    func scheduleStatsRefresh() {
        statsTask?.cancel()
        statsTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 250_000_000)
            guard !Task.isCancelled else { return }
            self?.refreshStats()
        }
    }

    func refreshStats() {
        let root = rootDirectory
        let images = imagesDirectory
        let httpDiskBytes = Int64(URLCache.shared.currentDiskUsage)
        Task.detached(priority: .utility) {
            var totalBytes = httpDiskBytes
            var imgCount = 0

            let fm = FileManager.default
            if let enumerator = fm.enumerator(at: root, includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey]) {
                for case let fileURL as URL in enumerator {
                    if let values = try? fileURL.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
                       values.isRegularFile == true {
                        totalBytes += Int64(values.fileSize ?? 0)
                        if fileURL.deletingLastPathComponent() == images {
                            imgCount += 1
                        }
                    }
                }
            }

            let finalBytes = totalBytes
            let finalCount = imgCount
            await MainActor.run {
                AppCacheService.shared.cachedBytes = finalBytes
                AppCacheService.shared.cachedImagesCount = finalCount
            }
        }
    }

    func clearMenuAndImageCaches() async {
        memoryCache.removeAll()
        await loader.clearDisk()
        try? FileManager.default.removeItem(at: menuSnapshotURL)
        URLCache.shared.removeAllCachedResponses()
        lastSyncedAt = nil
        refreshStats()
    }
}

struct CachedMenuImageView<Placeholder: View>: View {
    let urlString: String?
    @ViewBuilder let placeholder: () -> Placeholder

    @State private var uiImage: UIImage?

    init(urlString: String?, @ViewBuilder placeholder: @escaping () -> Placeholder) {
        self.urlString = urlString
        self.placeholder = placeholder
        _uiImage = State(initialValue: AppCacheService.shared.memoryCachedImage(for: urlString))
    }

    var body: some View {
        // Isolate `.fill` sizing inside `Color.clear.overlay` and clip hit testing
        // so tall photos never overflow vertically/horizontally to intercept neighboring cards.
        Color.clear
            .overlay {
                if let uiImage {
                    Image(uiImage: uiImage)
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .allowsHitTesting(false)
                } else {
                    placeholder()
                        .allowsHitTesting(false)
                }
            }
            .clipped()
            .contentShape(Rectangle())
            .task(id: urlString) {
            if let mem = AppCacheService.shared.memoryCachedImage(for: urlString) {
                uiImage = mem
                return
            }
            let loaded = await AppCacheService.shared.image(for: urlString)
            if !Task.isCancelled {
                uiImage = loaded
            }
        }
    }
}
