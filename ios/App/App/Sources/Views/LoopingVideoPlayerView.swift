import SwiftUI
import AVFoundation
import UIKit

enum BundleMedia {
    private static let imageCache: NSCache<NSString, UIImage> = {
        let c = NSCache<NSString, UIImage>()
        c.countLimit = 40
        return c
    }()
    private static let assetLock = NSLock()
    nonisolated(unsafe) private static var cachedVideoAssets: [String: AVURLAsset] = [:]

    static func image(named name: String, ext: String) -> UIImage? {
        let cacheKey = "\(name).\(ext)" as NSString
        if let cached = imageCache.object(forKey: cacheKey) {
            return cached
        }
        if let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Media"),
           let data = try? Data(contentsOf: url),
           let img = UIImage(data: data) {
            imageCache.setObject(img, forKey: cacheKey)
            return img
        }
        if let url = Bundle.main.url(forResource: name, withExtension: ext),
           let data = try? Data(contentsOf: url),
           let img = UIImage(data: data) {
            imageCache.setObject(img, forKey: cacheKey)
            return img
        }
        return nil
    }

    static func videoURL(named name: String, ext: String = "mp4") -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Media")
            ?? Bundle.main.url(forResource: name, withExtension: ext)
    }

    static func videoAsset(named name: String, ext: String = "mp4") -> AVURLAsset? {
        let key = "\(name).\(ext)"
        assetLock.lock()
        if let existing = cachedVideoAssets[key] {
            assetLock.unlock()
            return existing
        }
        assetLock.unlock()

        guard let url = videoURL(named: name, ext: ext) else { return nil }
        let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: false])
        assetLock.lock()
        cachedVideoAssets[key] = asset
        assetLock.unlock()
        return asset
    }
}

struct BundleMediaImage: View {
    let name: String
    let ext: String
    var contentMode: ContentMode = .fit

    var body: some View {
        if let uiImage = BundleMedia.image(named: name, ext: ext) {
            Image(uiImage: uiImage)
                .resizable()
                .aspectRatio(contentMode: contentMode)
        }
    }
}

final class PlayerContainerUIView: UIView {
    private var looper: AVPlayerLooper?
    private var queuePlayer: AVQueuePlayer?
    private var playerLayer = AVPlayerLayer()
    private var loadedAssetName: String?

    override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
        playerLayer.videoGravity = .resizeAspectFill
        playerLayer.masksToBounds = true
        layer.addSublayer(playerLayer)
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(resumePlayback),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        queuePlayer?.pause()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        playerLayer.frame = bounds
        CATransaction.commit()
    }

    func configure(assetName: String) {
        guard assetName != loadedAssetName,
              let asset = BundleMedia.videoAsset(named: assetName) else { return }
        loadedAssetName = assetName

        queuePlayer?.pause()
        looper = nil

        let item = AVPlayerItem(asset: asset)
        let player = AVQueuePlayer(items: [item])
        player.isMuted = true
        player.actionAtItemEnd = .none
        self.queuePlayer = player
        self.looper = AVPlayerLooper(player: player, templateItem: item)
        self.playerLayer.player = player
        player.play()
    }

    @objc private func resumePlayback() {
        queuePlayer?.play()
    }
}

struct LoopingVideoPlayerView: UIViewRepresentable {
    let resourceName: String
    let posterName: String

    func makeUIView(context: Context) -> PlayerContainerUIView {
        let view = PlayerContainerUIView()
        view.backgroundColor = .clear
        view.configure(assetName: resourceName)
        return view
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: PlayerContainerUIView, context: Context) -> CGSize? {
        proposal.replacingUnspecifiedDimensions()
    }

    func updateUIView(_ uiView: PlayerContainerUIView, context: Context) {
        uiView.configure(assetName: resourceName)
    }
}
