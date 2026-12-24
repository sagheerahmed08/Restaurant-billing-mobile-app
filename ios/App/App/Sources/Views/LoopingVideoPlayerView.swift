import SwiftUI
import AVFoundation
import UIKit

enum BundleMedia {
    static func image(named name: String, ext: String) -> UIImage? {
        if let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Media"),
           let data = try? Data(contentsOf: url),
           let img = UIImage(data: data) {
            return img
        }
        if let url = Bundle.main.url(forResource: name, withExtension: ext),
           let data = try? Data(contentsOf: url),
           let img = UIImage(data: data) {
            return img
        }
        return nil
    }

    static func videoURL(named name: String, ext: String = "mp4") -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Media")
            ?? Bundle.main.url(forResource: name, withExtension: ext)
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
    private var loadedURL: URL?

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

    func configure(url: URL?) {
        guard let url, url != loadedURL else { return }
        loadedURL = url

        queuePlayer?.pause()
        looper = nil

        let item = AVPlayerItem(url: url)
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
        view.configure(url: BundleMedia.videoURL(named: resourceName))
        return view
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: PlayerContainerUIView, context: Context) -> CGSize? {
        proposal.replacingUnspecifiedDimensions()
    }

    func updateUIView(_ uiView: PlayerContainerUIView, context: Context) {
        uiView.configure(url: BundleMedia.videoURL(named: resourceName))
    }
}
